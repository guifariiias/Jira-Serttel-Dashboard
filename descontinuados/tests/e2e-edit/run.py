"""Teste de navegador do modal de edição de chamados (comboboxes, teclado, validação, salvar).
Monta uma página de teste com o modal REAL do index.html, o main.css e o TicketEdit.js reais, e stubs
para o que depende de rede (Supabase/Chart.js). Requer: pip install playwright && playwright install chromium.
Uso: python3 tests/e2e-edit/run.py   (as fontes/ícones vêm de CDN, então os ícones não aparecem offline)."""
import os, re, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
U = lambda p: (ROOT / p).as_uri()
index = (ROOT / 'index.html').read_text(encoding='utf-8')
modal = re.search('<div class="modal-overlay" id="editTicketModal".*?\\n</div>\\n', index, re.S).group(0)
HEAD = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n<link rel="stylesheet" href="file:///home/claude/api/src/assets/styles/main.css"></head><body>\n<select id="filterRelator"></select><select id="filterSetor"></select><select id="filterPrioridade"></select><select id="filterResolucao"></select><input id="searchText" value="">\n<table><tbody id="tableBody"></tbody></table><span id="badgeTotal"></span>\n'
TAIL = '<script src="file:///home/claude/api/src/assets/scripts/State.js"></script>\n<script src="file:///home/claude/api/src/assets/scripts/Storage.js"></script>\n<script src="file:///home/claude/api/src/assets/scripts/Filters.js"></script>\n<script>\nfunction lockScroll(){} function unlockScroll(){} var _log=[];\nfunction updateDashboard(){ currentRows=getFilteredData(); _log.push(\'dash:\'+currentRows.length); }\nfunction renderTablePage(){ _log.push(\'table\'); } function saveUIPrefs(){}\nvar base={resumo:\'Impressora parada na recepção\',relator:\'Luiz Emanuel\',prioridade:\'Alta\',resolucao:\'Corrigido\',criado:\'2026-10-02\',atualizado:\'2026-10-03\'};\nallIssues=[{chave:\'T-1\',setor:\'TIC\',...base},{chave:\'T-2\',setor:\'CTB\',...base,relator:\'Hellen\',prioridade:\'Crítica\',resolucao:\'Itens concluídos\'},{chave:\'T-3\',setor:\'Call Center\',...base,resolucao:\'Recusado\'},{chave:\'T-4\',setor:\'Filial\',...base},{chave:\'T-5\',setor:\'CPD\',...base}];\nactiveSectors=new Map([[\'TIC\',true],[\'CTB\',true],[\'Call Center\',true],[\'Filial\',true],[\'CPD\',true]]); buildSetorColorMap(); populateFilters();\nlocalStorage.setItem(STORAGE_KEY, JSON.stringify({Outubro_2026:{mes:\'Outubro\',ano:\'2026\',issues:allIssues,activeSectors:[\'TIC\',\'CTB\',\'Call Center\',\'Filial\',\'CPD\'],resolvedTypes:[],criticalPriorities:[]}}));\nwindow._saved=[]; saveMonth=function(k,v){_saved.push([k,v]);return Promise.resolve(true);};\n</script>\n<script src="file:///home/claude/api/src/assets/scripts/TicketEdit.js"></script>\n</body></html>'
html = HEAD.replace('file:///home/claude/api/', ROOT.as_uri() + '/') + modal + TAIL.replace('file:///home/claude/api/', ROOT.as_uri() + '/')
page_path = Path(tempfile.mkdtemp()) / 'modal.html'
page_path.write_text(html, encoding='utf-8')
PAGE = page_path.as_uri()
from playwright.sync_api import sync_playwright
import sys
ok=True
def check(name,cond,extra=''):
    global ok; ok&=bool(cond); print(('PASS' if cond else 'FAIL'),name,extra)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox','--allow-file-access-from-files'])
    pg=b.new_page(viewport={'width':1100,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(PAGE); pg.evaluate("openEditTicket('T-1')")
    pg.wait_for_timeout(350)
    opts=lambda f: pg.eval_on_selector_all(f'#editList_{f} .combo-option','els=>els.map(e=>e.innerText.trim())')
    vis=lambda f: not pg.locator(f'#editList_{f}').is_hidden()
    # 1) setor já preenchido: o toggle mostra TODAS as opções (datalist mostrava só "TIC")
    pg.click('[data-combo=setor] .combo-toggle')
    check('setor abre com todas as opções',vis('setor') and len(opts('setor'))==5,str(opts('setor')))
    check('opção atual marcada',pg.locator('#editList_setor .combo-option.selected').inner_text().strip()=='TIC')
    # 2) filtro sem acento / sem caixa
    pg.fill('#edit_setor',''); pg.type('#edit_setor','ct')
    check('filtra ao digitar ("ct" -> CTB)',opts('setor')==['CTB'],str(opts('setor')))
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter')
    check('Enter escolhe e fecha a lista',pg.input_value('#edit_setor')=='CTB' and not vis('setor'))
    check('modal continua aberto após Enter',pg.locator('#editTicketModal.open').count()==1)
    # 3) Esc fecha só a lista
    pg.click('[data-combo=relator] .combo-toggle'); check('relator abre',vis('relator'))
    pg.keyboard.press('Escape')
    check('Esc fecha a lista, não o modal',not vis('relator') and pg.locator('#editTicketModal.open').count()==1)
    # 4) texto livre (sem sugestão) é aceito
    pg.fill('#edit_relator','Fulano Novo'); 
    check('sem sugestão mostra aviso',pg.locator('#editList_relator .combo-empty').count()==1)
    pg.keyboard.press('Escape')
    # 5) prioridade: somente escolha, cores, clique abre
    pg.click('#edit_prioridade'); check('prioridade abre ao clicar',vis('prioridade') and len(opts('prioridade'))>=5,str(opts('prioridade')))
    check('prioridade em ordem de gravidade',opts('prioridade')==['Gravíssima','Crítica','Alta','Média','Baixa'],str(opts('prioridade')))
    check('prioridade tem pontos coloridos',pg.locator('#editList_prioridade .combo-dot').count()>=5)
    check('prioridade é somente leitura',pg.get_attribute('#edit_prioridade','readonly') is not None)
    pg.click('#editList_prioridade .combo-option:has-text("Crítica")')
    check('escolha de prioridade por clique',pg.input_value('#edit_prioridade')=='Crítica' and not vis('prioridade'))
    # 6) uniformidade: mesma altura/borda em todos os campos de linha única
    sizes=pg.evaluate("""()=>['edit_setor','edit_relator','edit_prioridade','edit_resolucao','edit_criado','edit_atualizado'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();const c=getComputedStyle(document.getElementById(id));return [id,Math.round(r.height),c.borderTopWidth,c.fontSize]})""")
    check('mesma altura e borda em todos',len({(h,bw,fs) for _,h,bw,fs in sizes})==1,str(sizes))
    # 7) resolução (último combo) abre para cima se faltar espaço
    pg.set_viewport_size({'width':1100,'height':640}); pg.wait_for_timeout(150)
    pg.click('[data-combo=resolucao] .combo-toggle'); pg.wait_for_timeout(100)
    check('resolução abre (e cabe na tela)',vis('resolucao'))
    r=pg.evaluate("(()=>{const l=document.getElementById('editList_resolucao').getBoundingClientRect();return [l.top>=0,l.bottom<=innerHeight]})()")
    check('lista dentro da janela',all(r),str(r)); pg.keyboard.press('Escape')
    pg.set_viewport_size({'width':1100,'height':900})
    # 8) clicar fora fecha
    pg.click('[data-combo=setor] .combo-toggle'); pg.click('#editTicketTitle'); check('clique fora fecha',not vis('setor'))
    # 9) salvar: TIC->CTB + prioridade Crítica
    pg.fill('#edit_setor','ctb'); pg.click('#editSaveBtn'); pg.wait_for_timeout(300)
    s=pg.evaluate("[allIssues.find(i=>i.chave==='T-1'), _saved.length, document.getElementById('editTicketModal').classList.contains('open')]")
    check('salva com grafia padronizada e fecha',s[0]['setor']=='CTB' and s[0]['prioridade']=='Crítica' and s[1]==1 and s[2]==False,str(s))
    # 10) validação: relator vazio
    pg.evaluate("openEditTicket('T-2')"); pg.wait_for_timeout(300); pg.fill('#edit_relator',''); pg.click('#editSaveBtn')
    check('erro de campo obrigatório visível',pg.locator('#editErr_relator').is_visible() and pg.get_attribute('#edit_relator','aria-invalid')=='true')
    pg.screenshot(path=str(page_path.parent / 'err.png'))
    # 11) mobile
    pg.evaluate("openEditTicket('T-3')"); pg.set_viewport_size({'width':390,'height':780}); pg.wait_for_timeout(300)
    fs=pg.evaluate("getComputedStyle(document.getElementById('edit_setor')).fontSize")
    check('mobile: fonte 16px (sem zoom no iOS)',fs=='16px',fs)
    pg.click('[data-combo=prioridade] .combo-toggle'); pg.wait_for_timeout(150); pg.screenshot(path=str(page_path.parent / 'mobile.png'))
    pg.keyboard.press('Escape')
    # screenshot desktop com lista aberta
    pg.set_viewport_size({'width':1100,'height':900}); pg.evaluate("openEditTicket('T-1')"); pg.wait_for_timeout(300)
    pg.click('[data-combo=setor] .combo-toggle'); pg.wait_for_timeout(150); pg.screenshot(path=str(page_path.parent / 'desktop.png'))
    check('sem erros de JS',not errs,str(errs)); b.close()
print('RESULT','OK' if ok else 'FALHOU'); sys.exit(0 if ok else 1)
