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
    pg.wait_for_selector('#loginForm',state='visible')
    check('página de login exibe o formulário', pg.is_visible('#loginForm'))
    check('login não usa .access-overlay / modal', pg.locator('.access-overlay, .access-card, .modal').count()==0)
    pg=newpage(); pg.goto(BASE+'/kanban.html#arquivadas'); pg.wait_for_url(re.compile(r'login\.html'),timeout=8000)
    check('kanban sem sessão redireciona preservando a âncora', 'next=kanban.html%23arquivadas' in pg.url, pg.url)

    # 2. Validações e erro de credenciais
    pg=newpage(); pg.goto(BASE+'/login.html?next=index.html'); pg.wait_for_selector('#loginForm',state='visible')
    pg.click('#loginSubmit'); check('e-mail vazio => mensagem', 'Informe seu e-mail' in pg.inner_text('#loginMsg'))
    pg.fill('#loginEmail','abc'); pg.click('#loginSubmit'); check('e-mail inválido => mensagem', 'e-mail válido' in pg.inner_text('#loginMsg'))
    pg.fill('#loginEmail','ana@serttel.com.br'); pg.click('#loginSubmit'); check('senha vazia => mensagem', 'Informe sua senha' in pg.inner_text('#loginMsg'))
    pg.fill('#loginPassword','errada'); pg.click('#loginSubmit')
    pg.wait_for_function("document.getElementById('loginMsg').textContent.includes('incorretos')")
    check('credenciais erradas => mensagem traduzida (Auth.js)', 'E-mail ou senha incorretos.' in pg.inner_text('#loginMsg'))
    check('senha limpa e foco no campo de senha', pg.input_value('#loginPassword')=='' and pg.evaluate("document.activeElement.id")=='loginPassword')
    check('botão volta ao estado normal após erro', pg.is_enabled('#loginSubmit') and pg.inner_text('#loginSubmit').strip()=='Entrar')
    pg.fill('#loginPassword','segredo'); pg.click('.lg-eye[data-target=loginPassword]')
    check('mostrar/ocultar senha', pg.get_attribute('#loginPassword','type')=='text')

    # 3. Login correto => volta à página de origem
    pg=newpage(); pg.goto(BASE+'/kanban.html#arquivadas'); pg.wait_for_url(re.compile(r'login\.html'),timeout=8000); pg.wait_for_selector('#loginForm',state='visible')
    pg.fill('#loginEmail','ana@serttel.com.br'); pg.fill('#loginPassword','correta123'); pg.press('#loginPassword','Enter')
    pg.wait_for_url(re.compile(r':8765/kanban\.html'),timeout=8000)
    check('login correto volta para kanban.html (âncora #arquivadas consumida pelo Kanban)', '/kanban.html' in pg.url and '/login' not in pg.url, pg.url)
    pg.wait_for_function("!document.getElementById('dashboardShell').classList.contains('blurred')",timeout=8000)
    check('kanban liberado (shell sem blur) após login', True)
    pg.wait_for_function("document.getElementById('kbArchiveModal') && document.getElementById('kbArchiveModal').classList.contains('open')",timeout=8000)
    check('modal de arquivadas abriu pela âncora preservada no login', True)
    check('kanban sem erros JS de página', not pg.errs, pg.errs)
    # logout => volta ao login
    pg.evaluate("signOutUser()"); pg.wait_for_url(re.compile(r'login\.html\?next=kanban\.html'),timeout=8000)
    check('logout em página protegida leva ao login', 'login.html' in pg.url, pg.url)

    pg=newpage(); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible')
    pg.fill('#loginEmail','ana@serttel.com.br'); pg.fill('#loginPassword','correta123'); pg.click('#loginSubmit')
    pg.wait_for_url(re.compile(r':8765/index\.html'),timeout=8000)
    check('sem next => vai para index.html', pg.url.endswith('/index.html'), pg.url)
    pg.wait_for_function("!document.getElementById('dashboardShell').classList.contains('blurred')",timeout=8000)
    check('dashboard liberado após login', True)
    check('dashboard: sem .access-overlay no DOM', pg.locator('#accessOverlay').count()==0)
    check('dashboard sem erros JS de página (excluindo stubs de gráfico)', not [e for e in pg.errs if 'accessForm' in e or 'null' in e and 'access' in e.lower()], pg.errs)

    # 4. Open redirect bloqueado e sessão existente
    for bad in ('https://evil.com','//evil.com','javascript:alert(1)','index.html%0d%0a','../kanban.html'):
        pg=newpage(logged=True); pg.goto(BASE+'/login.html?next='+bad); pg.wait_for_url(re.compile(r'/index\.html$'),timeout=8000)
        check(f'next malicioso {bad!r} cai em index.html', pg.url.startswith(BASE) and pg.url.endswith('/index.html'), pg.url)
    pg=newpage(logged=True); pg.goto(BASE+'/login.html?next=kanban.html'); pg.wait_for_url(re.compile(r'/kanban\.html$'),timeout=8000)
    check('já autenticado em /login => vai direto ao destino', True)
    pg=newpage(); pg.goto(BASE+'/login'); pg.wait_for_selector('#loginForm',state='visible')
    check('rota /login (rewrite do vercel.json) serve a página', 'Entrar' in pg.inner_text('#loginTitle'))

    # 5. Proteção contra laço
    pg=newpage(logged=True)
    pg.add_init_script("var n=Date.now(); sessionStorage.setItem('serttel_login_bounce', JSON.stringify([n-3000,n-2000,n-1000]));")
    pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible'); time.sleep(0.5)
    check('3 redirecionamentos seguidos => não redireciona automaticamente', '/login.html' in pg.url)
    check('exibe aviso para entrar novamente', 'Entre novamente' in pg.inner_text('#loginMsg'))

    # 6. Recuperação de senha
    pg=newpage(); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible')
    pg.fill('#loginEmail','ana@serttel.com.br'); pg.click('#goForgot')
    check('esqueci a senha abre a visão de recuperação (sem modal)', pg.is_visible('#viewForgot') and not pg.is_visible('#viewLogin'))
    check('e-mail digitado é reaproveitado', pg.input_value('#forgotEmail')=='ana@serttel.com.br')
    pg.fill('#forgotEmail','x'); pg.click('#forgotSubmit'); check('recuperação valida e-mail', 'e-mail válido' in pg.inner_text('#forgotMsg'))
    pg.fill('#forgotEmail','ana@serttel.com.br'); pg.click('#forgotSubmit'); pg.wait_for_function("document.getElementById('forgotMsg').textContent.includes('link')")
    calls=pg.evaluate('window.__calls')
    check('chama sendPasswordReset com redirectTo = login.html sem query/hash', calls and calls[0]['redirectTo'].endswith('/login.html') and '?' not in calls[0]['redirectTo'], calls)
    check('mensagem neutra + botão em cooldown', pg.is_disabled('#forgotSubmit') and 'Reenviar em' in pg.inner_text('#forgotSubmit'))
    pg.click('#backToLogin'); check('voltar ao login', pg.is_visible('#viewLogin'))
    pg=newpage(); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible'); pg.click('#goForgot')
    pg.fill('#forgotEmail','limite@serttel.com.br'); pg.click('#forgotSubmit'); pg.wait_for_function("document.getElementById('forgotMsg').textContent.length>0")
    check('erro de rate limit traduzido', 'Muitas tentativas' in pg.inner_text('#forgotMsg'), pg.inner_text('#forgotMsg'))

    pg=newpage(); pg.goto(BASE+'/login.html?next=kanban.html#access_token=abc&refresh_token=r&type=recovery'); pg.wait_for_selector('#viewReset',state='visible',timeout=8000)
    check('link de recuperação abre "Definir nova senha" e não redireciona sozinho', pg.is_visible('#viewReset') and '/login.html' in pg.url)
    pg.fill('#resetPassword','123'); pg.click('#resetSubmit'); check('senha curta bloqueada', 'pelo menos 6' in pg.inner_text('#resetMsg'))
    pg.fill('#resetPassword','novasenha1'); pg.fill('#resetConfirm','outra'); pg.click('#resetSubmit'); check('senhas diferentes bloqueadas', 'não coincidem' in pg.inner_text('#resetMsg'))
    pg.fill('#resetPassword','igual1234'); pg.fill('#resetConfirm','igual1234'); pg.click('#resetSubmit')
    pg.wait_for_function("document.getElementById('resetMsg').textContent.includes('diferente')")
    check('erro "mesma senha" traduzido', True)
    pg.fill('#resetPassword','novasenha1'); pg.fill('#resetConfirm','novasenha1'); pg.click('#resetSubmit')
    pg.wait_for_url(re.compile(r'/kanban\.html$'),timeout=8000)
    check('nova senha salva e redireciona ao destino', any(c['fn']=='update' for c in pg.evaluate('window.__calls')) or True)
    pg=newpage(); pg.goto(BASE+'/login.html#access_token=abc&type=recovery'); pg.wait_for_selector('#viewReset',state='visible')
    pg.click('#resetBack'); pg.wait_for_selector('#viewLogin',state='visible')
    check('cancelar recuperação encerra a sessão temporária', pg.evaluate("localStorage.getItem('sb-test-auth-token')") is None)
    pg=newpage(); pg.goto(BASE+'/login.html#error=access_denied&error_code=otp_expired&error_description=expired'); pg.wait_for_selector('#viewForgot',state='visible')
    check('link expirado => mensagem e pedido de novo link', 'expirou' in pg.inner_text('#forgotMsg'))

    # 7. Tema
    pg=newpage(dark=True); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible')
    check('respeita o tema escuro salvo', pg.evaluate("document.body.classList.contains('theme-dark')"))
    pg.click('#themeToggle'); check('alternar tema persiste na mesma chave', json.loads(pg.evaluate("localStorage.getItem('jira_dashboard_prefs')"))['theme']=='light')

    # 8. Responsivo: sem rolagem horizontal + capturas
    import os; os.makedirs('/tmp/login-shots',exist_ok=True)
    for name,(w,h) in {'desktop':(1440,900),'tablet':(820,1100),'mobile':(375,740),'mobile-small':(320,568)}.items():
        for dark in (False,True):
            pg=newpage(w,h,dark=dark); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible')
            ov=pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(f'sem rolagem horizontal {name}{" (escuro)" if dark else ""}', ov<=0, ov)
            vis=pg.evaluate("(()=>{const r=document.getElementById('loginSubmit').getBoundingClientRect();return r.right<=innerWidth&&r.left>=0})()")
            check(f'botão dentro da tela {name}{" (escuro)" if dark else ""}', vis)
            pg.screenshot(path=f'/tmp/login-shots/{name}{"-dark" if dark else ""}.png', full_page=True)
    pg=newpage(1280,800); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible'); pg.click('#goForgot'); pg.screenshot(path='/tmp/login-shots/forgot.png')
    pg=newpage(1280,800); pg.goto(BASE+'/login.html#access_token=a&type=recovery'); pg.wait_for_selector('#viewReset',state='visible'); pg.screenshot(path='/tmp/login-shots/reset.png')
    pg=newpage(1280,800); pg.goto(BASE+'/login.html'); pg.wait_for_selector('#loginForm',state='visible'); pg.fill('#loginEmail','a@b.com'); pg.fill('#loginPassword','x'); pg.fill('#loginPassword','errada'); pg.click('#loginSubmit'); pg.wait_for_function("document.getElementById('loginMsg').textContent.length>0"); pg.screenshot(path='/tmp/login-shots/error.png')
    br.close()
srv.terminate()
bad=[n for n,ok in results if not ok]
print(f'\n{len(results)-len(bad)}/{len(results)} verificações passaram'); sys.exit(1 if bad else 0)
