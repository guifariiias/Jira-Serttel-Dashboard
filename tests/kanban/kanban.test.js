'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function loadLinkify() {
  const src = read('public/assets/scripts/Kanban/KanbanPage.js');
  const body = src.slice(src.indexOf('    function linkifyText'), src.indexOf('    function renderComments'));
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  return new Function('esc', body + '; return linkifyText;')(esc);
}

test('comentários: URL vira link seguro (classe kb-comment-link, nova aba, noopener)', () => {
  const l = loadLinkify();
  const out = l('veja https://serttel.com.br/x?a=1&b=2.');
  assert.match(out, /<a class="kb-comment-link" href="https:\/\/serttel\.com\.br\/x\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">/);
  assert.ok(out.endsWith('</a>.'));                       // ponto final fica fora do link
  assert.match(l('www.google.com'), /href="https:\/\/www\.google\.com"/);
  assert.equal(l('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.ok(!/<a /.test(l('javascript:alert(1)')));        // só http(s)/www
});
test('CSS: link de comentário é azul e sublinhado', () => {
  const css = read('public/assets/styles/kanban.css');
  assert.match(css, /a\.kb-comment-link[^}]*color:\s*#1a73e8[^}]*text-decoration:\s*underline/s);
});
test('login: link de acesso desligado e senha como tela principal', () => {
  assert.match(read('public/assets/scripts/Login.js'), /const MAGIC_LINK_ENABLED = false;/);
  const html = read('public/login.html');
  assert.match(html, /<section id="viewMagic"[^>]*hidden>/);
  assert.doesNotMatch(html, /<section id="viewLogin"[^>]*hidden>/);
});
test('colunas privadas: migração com RLS em colunas, tarefas, comentários e anexos', () => {
  const sql = read('database/baseline/20261230_schema.sql');
  for (const s of ['is_private', 'owner_id', 'kanban_can_see_column', 'kanban_columns_select', 'kanban_tasks_visible_column',
    'kanban_task_tags_visible_task', 'kanban_comments_authenticated_select', 'kanban_task_attachments_authenticated_select'])
    assert.ok(sql.includes(s), s);
  assert.match(sql,/policy kanban_columns_select .*owner_id/);
  const store = read('public/assets/scripts/Kanban/KanbanStore.js');
  assert.match(store, /is_private = true/);
});
test('chaves novas usam sequence sem reset ao restaurar',()=>{
  const sql=read('database/baseline/20261230_schema.sql');
  assert.match(sql,/nextval\('public.kanban_task_key_seq'/);
  assert.match(sql,/grant usage on sequence public.kanban_task_key_seq to authenticated/);
});

test('arquivar colunas: migração (RPCs + RLS só do dono) e ligação no front', () => {
  const sql = read('database/baseline/20261230_schema.sql');
  for (const s of ['kanban_archive_column', 'kanban_restore_column', 'is_archived', 'archived_with_column',
    'kanban_columns_select', 'Só quem criou a coluna'])
    assert.ok(sql.includes(s), s);
  const store = read('public/assets/scripts/Kanban/KanbanStore.js');
  assert.match(store, /rpc\('kanban_archive_column'/);
  assert.match(store, /rpc\('kanban_restore_column'/);
  const html = read('public/tarefas.html');
  for (const id of ['kbColArchiveModal', 'kbColArchiveConfirm', 'kbColArchiveText']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(read('public/assets/scripts/Kanban/KanbanPage.js'), /data-restore-column/);
});

test('bloco de notas: tarefa em coluna privada não exige Setor/Prioridade/Responsável', () => {
  const page = read('public/assets/scripts/Kanban/KanbanPage.js');
  assert.match(page, /function isNoteColumn/);
  assert.match(page, /\$\('kbTaskMetaFields'\)\.hidden = note/);
  assert.match(page, /sector: note \? \(existing \? existing\.sector : ''\)/);
  assert.ok(read('public/tarefas.html').includes('id="kbTaskMetaFields"'));
  const card = read('public/assets/scripts/Kanban/KanbanCard.js');
  assert.match(card, /function bodyHtml\(task, tags, note\)/);
});

test('modal: sem kb-task-status; seletores animados e prazo nos cards', () => {
  const html = read('public/tarefas.html');
  assert.ok(!html.includes('kb-task-status') && !html.includes('kbTaskStatusWrap'));
  assert.match(html, /id="kbTaskColumn"[^>]*data-no-enhance/);
  assert.ok(html.includes('KanbanSelect.js') && html.includes('id="kbTaskDue"'));
  assert.ok(!read('public/assets/styles/kanban.css').includes('.kb-task-status'));
  assert.match(read('database/baseline/20261230_schema.sql'), /"due_date" date/);
});
test('prazo: estados vencido / hoje / em breve e data sem deslocamento de fuso', () => {
  const src = read('public/assets/scripts/Kanban/KanbanCard.js');
  const g = {}; new Function('window', 'document', src.replace('const KanbanCard =', 'window.K ='))(g, {});
  const K = g.K, now = new Date(2026, 10, 27, 15, 0);   // 27/11/2026
  assert.equal(K.dueInfo('2026-11-26', now).state, 'overdue');
  assert.equal(K.dueInfo('2026-11-27', now).state, 'today');
  assert.equal(K.dueInfo('2026-11-28', now).state, 'soon');
  assert.equal(K.dueInfo('2026-12-20', now).state, 'later');
  assert.equal(K.dueInfo('2026-12-20', now).label, '20/12');
  const nextYear = K.dueInfo('2027-01-09', now);
  assert.equal(nextYear.label, '09/01/27');
  assert.match(nextYear.title, /Prazo: 09\/01\/2027 \(vence em 43 dias\)/);
  assert.equal(K.dueInfo('', now), null);
  assert.equal(K.parseDue('2026-11-27').getDate(), 27);
});

test('prazo sem ícone; calendário abre ao clicar no campo; modais leves', () => {
  const html = read('public/tarefas.html');
  assert.ok(!/Prazo[^<]*<em/.test(html.replace(/<i [^>]*><\/i>\s*/g, '')) || !html.includes('fa-calendar-day'));
  assert.ok(!html.includes('fa-calendar-day'));
  assert.ok(!read('public/assets/scripts/Kanban/KanbanCard.js').includes('fa-calendar-day'));
  assert.match(read('public/assets/scripts/Kanban/KanbanPage.js'), /dueInput\.showPicker\(\)/);
  const css = read('public/assets/styles/kanban.css');
  assert.match(css, /\.page-kanban \.modal-overlay \{ backdrop-filter: none/);
  assert.match(css, /\.perf-lite \.modal/);
  assert.match(read('public/assets/scripts/Kanban/KanbanBoard.js'), /isDragging\(\) \|\| isModalBusy\(\)/);
});

test('card: sem foco no título ao abrir, Tags sobre o card, Esc fecha só o de cima, carregando e hover simples', () => {
  const page = read('public/assets/scripts/Kanban/KanbanPage.js');
  assert.match(page, /if \(!task\) \{ \$\('kbTaskSummary'\)\.focus\(\); return; \}/);
  assert.doesNotMatch(page, /\$\('kbTaskManageTags'\)\.addEventListener\('click', \(\) => \{ closeModal/);
  assert.match(page, /topFirst\.find\(id => isOpen\(\$\(id\)\)\)/);
  assert.match(page, /function commentsSkeletonHtml/);
  assert.match(page, /data-retry-comments/);
  const css = read('public/assets/styles/kanban.css');
  assert.match(css, /\.kb-skel::after/);
  assert.match(css, /@media \(hover: hover\) \{\s*\.kb-card:hover \.kb-card-body \{ border-color/);
  assert.doesNotMatch(css, /\.kb-card:hover \.kb-card-body \{[^}]*translateY/);
  assert.match(css, /#kbTagsModal \{ z-index: 1100; \}/);
});

test('seletor: botão antes do select (clique no rótulo abre o certo); barra de carregamento; sem blur', () => {
  const sel = read('public/assets/scripts/Kanban/KanbanSelect.js');
  assert.ok(sel.indexOf('wrap.appendChild(trigger);') < sel.indexOf('wrap.appendChild(select);'));
  assert.match(read('public/assets/scripts/Kanban/KanbanPage.js'), /function setModalLoading/);
  const css = read('public/assets/styles/kanban.css');
  assert.match(css, /\.kb-task-modal\.is-loading::before/);
  assert.match(css, /\.page-kanban \.modal-overlay \{ backdrop-filter: none/);
  assert.match(css, /\.perf-lite \.modal-overlay \{[^}]*backdrop-filter: none/);
});

test('prazo: tag Concluído deixa o prazo verde e sem aviso de vencimento', () => {
  const src = read('public/assets/scripts/Kanban/KanbanCard.js');
  const g = {}; new Function('window', 'document', src.replace('const KanbanCard =', 'window.K ='))(g, {});
  const K = g.K, now = new Date(2026, 10, 27);
  const tags = [{ id: 't1', name: 'Em andamento' }, { id: 't2', name: 'Concluído' }, { id: 't3', name: 'concluida' }];
  assert.equal(K.isDone({ tagIds: ['t2'] }, tags), true);
  assert.equal(K.isDone({ tagIds: ['t3'] }, tags), true);
  assert.equal(K.isDone({ tagIds: ['t1'] }, tags), false);
  const atrasada = K.dueInfo('2026-11-01', now, true);          // vencida, mas concluída
  assert.equal(atrasada.state, 'done');
  assert.ok(!/venc/i.test(atrasada.title));
  assert.equal(K.dueInfo('2026-11-01', now, false).state, 'overdue');
  assert.match(read('public/assets/styles/kanban.css'), /\.kb-due--done \{ color: #12864e/);
});
