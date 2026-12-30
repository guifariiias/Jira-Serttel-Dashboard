'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const X = require('../../public/assets/scripts/Kanban/KanbanExport.js');
const D = require('../../public/assets/scripts/Kanban/KanbanDueAlerts.js');
const R = require('../../public/assets/scripts/ErrorReporter.js');
const logError = require('../../api/log-error.js');

// ---------- Exportação CSV ----------
test('CSV: separador ;, BOM, datas pt-BR e tags', () => {
  const csv = X.buildCsv(
    [{ key: 'TAR-1', summary: 'Corrigir; "login"', columnId: 'c1', priority: 'Alta', sector: 'TIC', assignee: 'Ana', dueDate: '2026-12-05', tagIds: ['t1', 't2'] }],
    { columnTitle: () => 'Em andamento', tagName: id => ({ t1: 'Bug', t2: 'Urgente' }[id]) }
  );
  assert.ok(csv.startsWith('\uFEFFChave;Resumo;Status;Prioridade;Setor;Responsável;Prazo;Tags\r\n'));
  assert.ok(csv.includes('TAR-1;"Corrigir; ""login""";Em andamento;Alta;TIC;Ana;05/12/2026;Bug, Urgente'));
});
test('CSV: proteção contra injeção de fórmula e quebras de linha', () => {
  for (const evil of ['=HYPERLINK("http://x")', '+cmd|calc', '-2+3', '@SUM(A1)']) assert.ok(X.csvCell(evil).replace(/^"/, '').startsWith("'"), evil);
  assert.equal(X.csvCell('linha1\nlinha2'), 'linha1 linha2');
  assert.equal(X.csvCell(null), '');
});

// ---------- Alertas de prazo ----------
test('prazos: atrasadas, hoje e amanhã (ignora arquivadas e datas inválidas)', () => {
  const tasks = [
    { dueDate: '2026-11-20' }, { dueDate: '2026-11-28' }, { dueDate: '2026-11-28' }, { dueDate: '2026-11-29' },
    { dueDate: '2026-12-30' }, { dueDate: '' }, { dueDate: 'lixo' }, { dueDate: '2026-11-01', isArchived: true },
  ];
  const s = D.summarizeDue(tasks, '2026-11-28');
  assert.deepEqual(s, { overdue: 1, today: 2, tomorrow: 1 });
  assert.equal(D.describe(s), '1 tarefa atrasada · 2 vencem hoje · 1 vence amanhã');
  assert.equal(D.describe({ overdue: 0, today: 0, tomorrow: 0 }), '');
});
test('prazos: "amanhã" vira o mês/ano corretamente', () => {
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(D.addDays('2028-02-28', 1), '2028-02-29');
});

// ---------- Relatório de erros ----------
test('ErrorReporter: corta campos e remove query/hash da página', () => {
  const p = R.buildPayload({ message: 'x'.repeat(999), source: 's', line: '12', col: 'a', stack: 'y'.repeat(5000) }, 'https://app.serttel.com.br/tarefas?token=abc#frag');
  assert.equal(p.message,'Error');
  assert.equal(p.stack,undefined);
  assert.equal(p.page,'tarefas');
  assert.equal(p.source,'');
  assert.doesNotMatch(JSON.stringify(p),/token|frag|abc/);
  assert.equal(p.line, 12);
  assert.equal(p.col, 0);
});
function call(req) {
  const res = { headers: {}, statusCode: 0, ended: false, setHeader(k, v) { this.headers[k] = v; }, end() { this.ended = true; return this; } };
  const logs = [];
  return logError(req, res, { log: (...a) => logs.push(a.join(' ')) }).then(() => ({ res, logs }));
}
test('api/log-error: aceita POST válido (204) e escreve uma linha de log sem quebras', async () => {
  const { res, logs } = await call({ method: 'POST', headers: { host: 'a.com', origin: 'https://a.com' }, body: { message: 'boom\nlinha2', page: '/x', stack: 's' } });
  assert.equal(res.statusCode, 204);
  assert.equal(logs.length, 1);
  assert.ok(!/\n/.test(logs[0]));
});
test('api/log-error: recusa método errado, outra origem e corpo inválido', async () => {
  assert.equal((await call({ method: 'GET', headers: {} })).res.statusCode, 405);
  assert.equal((await call({ method: 'POST', headers: { host: 'a.com', origin: 'https://evil.com' }, body: { message: 'x' } })).res.statusCode, 403);
  assert.equal((await call({ method: 'POST', headers: { host: 'a.com', origin: 'https://a.com' }, body: { nada: 1 } })).res.statusCode, 400);
  assert.equal((await call({ method: 'POST', headers: { host: 'a.com', origin: 'https://a.com' }, body: 'não é json' })).res.statusCode, 400);
});

// ---------- Infra / hardening ----------
test('vercel.json: cabeçalhos de segurança, CSP sem frame/objetos e redirect do /kanban', () => {
  const v = JSON.parse(read('vercel.json'));
  const all = Object.fromEntries(v.headers.find(h => h.source === '/(.*)').headers.map(h => [h.key, h.value]));
  for (const k of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Content-Security-Policy']) assert.ok(all[k], k);
  const csp = all['Content-Security-Policy'];
  for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) assert.ok(csp.includes(d), d);
  assert.match(csp, /connect-src[^;]*https:\/\/\*\.supabase\.co[^;]*wss:\/\/\*\.supabase\.co/);
  assert.ok(v.redirects.some(r => r.source === '/kanban' && r.destination === '/tarefas'));
});
test('páginas: todo script/estilo de CDN tem versão fixa (nada de @2, @latest)', () => {
  for (const f of ['public/index.html', 'public/tarefas.html', 'public/login.html']) {
    const urls = [...read(f).matchAll(/(?:src|href)="(https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)[^"]+)"/g)].map(m => m[1]);
    assert.ok(urls.length > 0, f);
    for (const u of urls) assert.match(u, /@\d+\.\d+\.\d+|\/\d+\.\d+\.\d+(-[\w.]+)?\//, `${f}: ${u}`);
  }
});
test('páginas carregam ErrorReporter; tarefas tem exportação e alertas; filtros salvos foram removidos', () => {
  for (const f of ['public/index.html', 'public/tarefas.html', 'public/login.html']) assert.ok(read(f).includes('ErrorReporter.js'), f);
  assert.ok(!read('public/index.html').includes('SavedFilters'));
  assert.ok(!read('public/tarefas.html').includes('SavedFilters.js'));
  assert.ok(!/saved-filters/.test(read('public/assets/styles/main.css')));
  const t = read('public/tarefas.html');
  for (const s of ['id="kbExportBtn"', 'KanbanExport.js', 'KanbanDueAlerts.js']) assert.ok(t.includes(s), s);
});
test('repositório: kanban.html duplicado removido; .gitignore protege o privado e não esconde o que vai a produção; CI existe', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'kanban.html')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'gitignore')));
  const ignore = read('.gitignore').split(/\r?\n/).map(l => l.trim());
  for (const dir of ['/api/', '/public/']) assert.ok(!ignore.includes(dir), dir + ' vai para produção: não pode ser ignorado');
  for (const dir of ['/_privado/', '/supabase/', '/tests/', '/docs/']) assert.ok(ignore.includes(dir), dir + ' não pode ir para o Git');
  assert.ok(ignore.includes('.env') && ignore.includes('node_modules/'));
  assert.match(read('.github/workflows/ci.yml'), /npm run lint/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.scripts.test && pkg.scripts.lint);
});
test('código-fonte legível: arquivos de login não estão minificados', () => {
  for (const f of ['public/login.html', 'public/assets/scripts/Login.js', 'public/assets/scripts/Auth.js', 'public/assets/scripts/Supabase.js', 'public/assets/styles/login.css']) {
    const lines = read(f).split('\n');
    assert.ok(lines.length > 30, `${f} tem ${lines.length} linhas`);
    assert.ok(Math.max(...lines.map(l => l.length)) < 600, f);
  }
});

const schema = read('database/baseline/20261230_schema.sql');
test('meses têm RLS e leitor/editor autenticados',()=>{
  assert.match(schema,/alter table public.saved_months enable row level security/i);
  assert.match(schema,/policy dashboard_read .*authenticated.*viewer.*editor/);
});
test('gravação de meses exige editor e ator da sessão',()=>{
  for(const op of ['add','update','delete'])assert.match(schema,new RegExp('policy dashboard_'+op+' .*authenticated.*editor'));
  assert.match(schema,/auth.uid\(\) is distinct from p_actor or public.dashboard_access_v1\(\)<>'editor'/);
});
test('o quadro usa visibilidade própria de coluna e tarefa',()=>{
  assert.match(schema,/policy kanban_tasks_visible_column .*kanban_can_see_column/);
  assert.match(schema,/policy kanban_columns_select .*is_private.*owner_id/);
});
test('anônimo sem acesso ao RPC de perfil do dashboard',()=>{
  assert.match(schema,/revoke all on function dashboard_access_v1\(\) from public, anon/);
  assert.doesNotMatch(schema,/grant execute on function dashboard_access_v1.*to (public|anon)/);
});
test('o cliente valida a conta atual antes de editar',()=>{
  const src=read('public/assets/scripts/MonthSync.js');
  assert.match(src,/rpc\('dashboard_access_v1'\)/);
  assert.match(src,/dashboardRole === 'editor'.*currentAuthUser\?\.id === monthActor/);
  for(const f of ['TicketEdit','XLSXImporter','Months','Table'])assert.match(read('public/assets/scripts/'+f+'.js'),/canEditMonths\(\)/);
});
test('permissão de leitura não libera importação ou escrita em fila',()=>{
  const src=read('public/assets/scripts/MonthSync.js');
  assert.match(src,/section.hidden = !canEditMonths\(\)/);
  assert.match(src,/!canEditMonths\(\) \|\| item.actor !== monthActor/);
});
