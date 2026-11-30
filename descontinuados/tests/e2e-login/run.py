import sys,os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import subprocess, time, sys, json, re
from playwright.sync_api import sync_playwright
from stubs import SUPABASE, GENERIC

import os; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')); PORT=8765; BASE=f'http://127.0.0.1:{PORT}'
srv=subprocess.Popen([sys.executable,os.path.join(os.path.dirname(os.path.abspath(__file__)),'server.py'),ROOT,str(PORT)]); time.sleep(0.8)
results=[]
def check(name, cond, extra=''):
    results.append((name,bool(cond))); print(('PASS ' if cond else 'FAIL ')+name+(f'  [{extra}]' if (extra and not cond) else ''))

def route_handler(route):
    u=route.request.url
    if u.startswith(BASE): return route.continue_()
    if 'supabase-js' in u: return route.fulfill(status=200,content_type='application/javascript',body=SUPABASE)
    if any(k in u for k in ('chart.js','xlsx','jspdf','sortablejs')): return route.fulfill(status=200,content_type='application/javascript',body=GENERIC)
    if u.endswith('.js') or '/script' in u: return route.fulfill(status=200,content_type='application/javascript',body='')
    if u.endswith('.css') or 'fonts.googleapis' in u: return route.fulfill(status=200,content_type='text/css',body='')
    return route.abort()

def open_password(pg):
    pg.wait_for_selector('#goPassword',state='visible'); pg.click('#goPassword')
    pg.wait_for_selector('#loginForm',state='visible')

def login_ls(page, logged=True):
    page.add_init_script("""
      if (%s && !sessionStorage.getItem('__seeded')) { localStorage.setItem('sb-test-auth-token', JSON.stringify({access_token:'tok',user:{id:'u1',email:'ana@serttel.com.br'}})); sessionStorage.setItem('__seeded','1'); }
    """ % ('true' if logged else 'false'))

with sync_playwright() as p:
    br=p.chromium.launch()
    def newpage(w=1280,h=800, logged=False, dark=False):
        ctx=br.new_context(viewport={'width':w,'height':h}); pg=ctx.new_page(); pg.route('**/*',route_handler)
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.errs=errs
        if logged: login_ls(pg,True)
        if dark: pg.add_init_script("localStorage.setItem('jira_dashboard_prefs', JSON.stringify({theme:'dark'}))")
        return pg

    # 1. Rotas protegidas sem sessão -> login (sem modal)
    pg=newpage(); pg.goto(BASE+'/index.html'); pg.wait_for_url(re.compile(r'login\.html\?next=index\.html'),timeout=8000)
    check('dashboard sem sessão redireciona para login.html?next=index.html', 'login.html?next=index.html' in pg.url, pg.url)
    pg.wait_for_selector('#magicForm',state='visible')
    check('página de login abre no link de acesso', pg.is_visible('#magicForm'))
    check('NÃO existe opção de senha (sem campo de senha, sem botão, sem "esqueci")', pg.locator('input[type=password], #goPassword, #goForgot, #viewLogin, #viewForgot, #viewReset').count()==0 and 'entrar com senha' not in pg.inner_text('body').lower())
    check('login não usa .access-overlay / modal', pg.locator('.access-overlay, .access-card, .modal').count()==0)
    pg=newpage(); pg.goto(BASE+'/kanban.html#arquivadas'); pg.wait_for_url(re.compile(r'login\.html'),timeout=8000)
    check('kanban sem sessão redireciona preservando a âncora', 'next=kanban.html%23arquivadas' in pg.url, pg.url)

    # 3. Login pelo link do e-mail => volta à página de origem
    pg=newpage(); pg.goto(BASE+'/kanban.html#arquivadas'); pg.wait_for_url(re.compile(r'login\.html'),timeout=8000); pg.wait_for_selector('#magicForm',state='visible')
    pg.fill('#magicEmail','ana@serttel.com.br'); pg.click('#magicSubmit'); pg.wait_for_selector('#magicSent',state='visible')
    tab=pg.context.new_page(); tab.route('**/*',route_handler); tab.errs=[]; tab.on('pageerror',lambda e: tab.errs.append(str(e)))
    tab.goto(BASE+'/login.html#access_token=a&refresh_token=r&type=magiclink'); tab.wait_for_url(re.compile(r':8765/kanban\.html'),timeout=8000)
    pg=tab
    check('link do e-mail volta para kanban.html', '/kanban.html' in pg.url and '/login' not in pg.url, pg.url)
    pg.wait_for_function("!document.getElementById('dashboardShell').classList.contains('blurred')",timeout=8000)
    check('kanban liberado (shell sem blur) após login', True)
    pg.wait_for_function("document.getElementById('kbArchiveModal') && document.getElementById('kbArchiveModal').classList.contains('open')",timeout=8000)
    check('modal de arquivadas abriu pela âncora preservada no login', True)
    check('kanban sem erros JS de página', not pg.errs, pg.errs)
    # logout => volta ao login
    pg.evaluate("signOutUser()"); pg.wait_for_url(re.compile(r'login\.html\?next=kanban\.html'),timeout=8000)
    check('logout em página protegida leva ao login', 'login.html' in pg.url, pg.url)

    # 4. Open redirect bloqueado e sessão existente
    for bad in ('https://evil.com','//evil.com','javascript:alert(1)','index.html%0d%0a','../kanban.html'):
        pg=newpage(logged=True); pg.goto(BASE+'/login.html?next='+bad); pg.wait_for_url(re.compile(r'/index\.html$'),timeout=8000)
        check(f'next malicioso {bad!r} cai em index.html', pg.url.startswith(BASE) and pg.url.endswith('/index.html'), pg.url)
    pg=newpage(logged=True); pg.goto(BASE+'/login.html?next=kanban.html'); pg.wait_for_url(re.compile(r'/kanban\.html$'),timeout=8000)
    check('já autenticado em /login => vai direto ao destino', True)
    pg=newpage(); pg.goto(BASE+'/login'); open_password(pg)
    check('rota /login (rewrite do vercel.json) serve a página', 'Entrar' in pg.inner_text('#magicTitle'))

    # 5. Proteção contra laço
    pg=newpage(logged=True)
    pg.add_init_script("var n=Date.now(); sessionStorage.setItem('serttel_login_bounce', JSON.stringify([n-3000,n-2000,n-1000]));")
    pg.goto(BASE+'/login.html'); open_password(pg); time.sleep(0.5)
    check('3 redirecionamentos seguidos => não redireciona automaticamente', '/login.html' in pg.url)
    check('exibe aviso para entrar novamente', 'Entre novamente' in pg.inner_text('#magicMsg'))

    pg=newpage(); pg.goto(BASE+'/login.html#error=access_denied&error_code=otp_expired&error_description=expired'); pg.wait_for_selector('#viewMagic',state='visible')
    check('link expirado => mensagem e pedido de novo link', 'expirou' in pg.inner_text('#magicMsg'))

    # 5b. Link mágico (sem senha)
    pg=newpage(); pg.goto(BASE+'/login.html?next=kanban.html'); pg.wait_for_selector('#magicForm',state='visible')
    pg.click('#magicSubmit'); check('link: e-mail vazio => mensagem', 'Informe seu e-mail' in pg.inner_text('#magicMsg'))
    pg.fill('#magicEmail','abc'); pg.click('#magicSubmit'); check('link: e-mail inválido => mensagem', 'e-mail válido' in pg.inner_text('#magicMsg'))
    pg.fill('#magicEmail','ana@serttel.com.br'); pg.click('#magicSubmit'); pg.wait_for_selector('#magicSent',state='visible')
    c=pg.evaluate('window.__calls')[0]
    check('signInWithOtp com shouldCreateUser=false (só usuários pré-cadastrados)', c['fn']=='otp' and c['options']['shouldCreateUser'] is False, c)
    check('emailRedirectTo = login.html sem query/hash', c['options']['emailRedirectTo'].endswith('/login.html'), c)
    check('painel "Verifique seu e-mail" mostra o endereço e esconde o formulário', 'ana@serttel.com.br' in pg.inner_text('#magicSentEmail') and not pg.is_visible('#magicForm'))
    check('reenvio fica em cooldown', pg.is_disabled('#magicResend') and 'Reenviar em' in pg.inner_text('#magicResend'))
    pg.click('#magicChange'); check('usar outro e-mail volta ao formulário', pg.is_visible('#magicForm') and not pg.is_visible('#magicSent'))
    pg.fill('#magicEmail','naoexiste@serttel.com.br'); pg.click('#magicSubmit'); pg.wait_for_function("document.getElementById('magicMsg').textContent.length>0")
    check('e-mail NÃO cadastrado => mostra erro (não "Verifique seu e-mail")', 'não está cadastrado' in pg.inner_text('#magicMsg') and pg.is_hidden('#magicSent') and pg.is_visible('#magicForm'), pg.inner_text('#magicMsg'))
    check('campo de e-mail marcado como inválido', pg.get_attribute('#magicEmail','aria-invalid')=='true')
    pg.fill('#magicEmail','limite@serttel.com.br'); pg.click('#magicSubmit'); pg.wait_for_function("document.getElementById('magicMsg').textContent.length>0")
    check('rate limit traduzido', 'Muitas tentativas' in pg.inner_text('#magicMsg'))
    # retorno pelo link, em OUTRA aba do mesmo navegador (destino guardado)
    pg=newpage(); pg.goto(BASE+'/login.html?next=kanban.html'); pg.wait_for_selector('#magicForm',state='visible')
    pg.fill('#magicEmail','ana@serttel.com.br'); pg.click('#magicSubmit'); pg.wait_for_selector('#magicSent',state='visible')
    tab=pg.context.new_page(); tab.route('**/*',route_handler)
    tab.goto(BASE+'/login.html#access_token=a&refresh_token=r&type=magiclink'); tab.wait_for_url(re.compile(r':8765/kanban\.html'),timeout=8000)
    check('link do e-mail (nova aba) autentica e vai ao destino original', '/kanban.html' in tab.url, tab.url)
    pg=newpage(); pg.goto(BASE+'/login.html#access_token=a&refresh_token=r&type=recovery'); pg.wait_for_url(re.compile(r':8765/index\.html'),timeout=8000)
    check('link antigo de recuperação de senha apenas autentica (sem tela de nova senha)', pg.url.endswith('/index.html'), pg.url)
    pg=newpage(); pg.goto(BASE+'/login.html#access_token=a&refresh_token=r&type=magiclink'); pg.wait_for_url(re.compile(r':8765/index\.html'),timeout=8000)
    check('link sem destino guardado vai para index.html', pg.url.endswith('/index.html'), pg.url)
    pg=newpage(); pg.goto(BASE+'/login.html#error=access_denied&error_code=otp_expired'); pg.wait_for_selector('#viewMagic',state='visible')
    check('link expirado/usado => pede novo link', 'Solicite um novo link' in pg.inner_text('#magicMsg'))

    # 7. Tema
    pg=newpage(dark=True); pg.goto(BASE+'/login.html'); open_password(pg)
    check('respeita o tema escuro salvo', pg.evaluate("document.body.classList.contains('theme-dark')"))
    pg.click('#themeToggle'); check('alternar tema persiste na mesma chave', json.loads(pg.evaluate("localStorage.getItem('jira_dashboard_prefs')"))['theme']=='light')

    # 8. Responsivo: sem rolagem horizontal + capturas
    import os; os.makedirs('/tmp/login-shots',exist_ok=True)
    for name,(w,h) in {'desktop':(1440,900),'tablet':(820,1100),'mobile':(375,740),'mobile-small':(320,568)}.items():
        for dark in (False,True):
            pg=newpage(w,h,dark=dark); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#magicForm',state='visible')
            ov=pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(f'sem rolagem horizontal {name}{" (escuro)" if dark else ""}', ov<=0, ov)
            vis=pg.evaluate("(()=>{const r=document.getElementById('magicSubmit').getBoundingClientRect();return r.right<=innerWidth&&r.left>=0})()")
            check(f'botão dentro da tela {name}{" (escuro)" if dark else ""}', vis)
            pg.screenshot(path=f'/tmp/login-shots/{name}{"-dark" if dark else ""}.png', full_page=True)
    pg=newpage(1280,800); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#magicForm',state='visible'); pg.fill('#magicEmail','naoexiste@serttel.com.br'); pg.click('#magicSubmit'); pg.wait_for_function("document.getElementById('magicMsg').textContent.length>0"); pg.screenshot(path='/tmp/login-shots/nao-cadastrado.png')
    br.close()
srv.terminate()
bad=[n for n,ok in results if not ok]
print(f'\n{len(results)-len(bad)}/{len(results)} verificações passaram'); sys.exit(1 if bad else 0)
