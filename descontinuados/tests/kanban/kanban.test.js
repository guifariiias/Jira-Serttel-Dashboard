'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function loadLinkify() {
  const src = read('src/assets/scripts/Kanban/KanbanPage.js');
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
  const css = read('src/assets/styles/kanban.css');
  assert.match(css, /a\.kb-comment-link[^}]*color:\s*#1a73e8[^}]*text-decoration:\s*underline/s);
});
test('login: link de acesso desligado e senha como tela principal', () => {
  assert.match(read('src/assets/scripts/Login.js'), /const MAGIC_LINK_ENABLED = false;/);
  const html = read('login.html');
  assert.match(html, /<section id="viewMagic"[^>]*hidden>/);
  assert.doesNotMatch(html, /<section id="viewLogin"[^>]*hidden>/);
});
test('colunas privadas: migração com RLS em colunas, tarefas, comentários e anexos', () => {
  const sql = read('supabase/migrations/20261126_kanban_private_columns.sql');
  for (const s of ['is_private', 'owner_id', 'kanban_can_see_column', 'kanban_columns_select', 'kanban_tasks_visible_column',
    'kanban_task_tags_visible_task', 'kanban_comments_authenticated_select', 'kanban_task_attachments_authenticated_select'])
    assert.ok(sql.includes(s), s);
  assert.doesNotMatch(sql, /USING \(true\)/);
  const store = read('src/assets/scripts/Kanban/KanbanStore.js');
  assert.match(store, /is_private = true/);
});
test('reset de chaves: duas fases, backup e ajuste da sequence', () => {
  const sql = read('supabase/migrations/20261126_kanban_task_keys_reset.sql');
  for (const s of ["'TMP-'", 'kanban_task_key_backup_20261126', "setval('public.kanban_task_key_seq'", "lpad("]) assert.ok(sql.includes(s), s);
  assert.ok(fs.existsSync(path.join(ROOT, 'supabase/rollback/20261126_kanban_task_keys_reset_down.sql')));
});

test('arquivar colunas: migração (RPCs + RLS só do dono) e ligação no front', () => {
  const sql = read('supabase/migrations/20261127_kanban_archive_columns.sql');
  for (const s of ['kanban_archive_column', 'kanban_restore_column', 'is_archived', 'archived_with_column',
    'NOT is_private AND NOT is_archived', 'Só quem criou a coluna'])
    assert.ok(sql.includes(s), s);
  assert.ok(fs.existsSync(path.join(ROOT, 'supabase/rollback/20261127_kanban_archive_columns_down.sql')));
  const store = read('src/assets/scripts/Kanban/KanbanStore.js');
  assert.match(store, /rpc\('kanban_archive_column'/);
  assert.match(store, /rpc\('kanban_restore_column'/);
  const html = read('tarefas.html');
  for (const id of ['kbColArchiveModal', 'kbColArchiveConfirm', 'kbColArchiveText']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(read('src/assets/scripts/Kanban/KanbanPage.js'), /data-restore-column/);
});

test('bloco de notas: tarefa em coluna privada não exige Setor/Prioridade/Responsável', () => {
  const page = read('src/assets/scripts/Kanban/KanbanPage.js');
  assert.match(page, /function isNoteColumn/);
  assert.match(page, /\$\('kbTaskMetaFields'\)\.hidden = note/);
  assert.match(page, /sector: note \? \(existing \? existing\.sector : ''\)/);
  assert.ok(read('tarefas.html').includes('id="kbTaskMetaFields"'));
  const card = read('src/assets/scripts/Kanban/KanbanCard.js');
  assert.match(card, /function bodyHtml\(task, tags, note\)/);
});

test('modal: sem kb-task-status; seletores animados e prazo nos cards', () => {
  const html = read('tarefas.html');
  assert.ok(!html.includes('kb-task-status') && !html.includes('kbTaskStatusWrap'));
  assert.match(html, /id="kbTaskColumn"[^>]*data-no-enhance/);
  assert.ok(html.includes('KanbanSelect.js') && html.includes('id="kbTaskDue"'));
  assert.ok(!read('src/assets/styles/kanban.css').includes('.kb-task-status'));
  assert.match(read('supabase/migrations/20261128_kanban_task_due_date.sql'), /ADD COLUMN IF NOT EXISTS due_date DATE/);
});
test('prazo: estados vencido / hoje / em breve e data sem deslocamento de fuso', () => {
  const src = read('src/assets/scripts/Kanban/KanbanCard.js');
  const g = {}; new Function('window', 'document', src.replace('const KanbanCard =', 'window.K ='))(g, {});
  const K = g.K, now = new Date(2026, 10, 27, 15, 0);   // 27/11/2026
  assert.equal(K.dueInfo('2026-11-26', now).state, 'overdue');
  assert.equal(K.dueInfo('2026-11-27', now).state, 'today');
  assert.equal(K.dueInfo('2026-11-28', now).state, 'soon');
  assert.equal(K.dueInfo('2026-12-20', now).state, 'later');
  assert.equal(K.dueInfo('', now), null);
  assert.equal(K.parseDue('2026-11-27').getDate(), 27);
});

test('prazo sem ícone; calendário abre ao clicar no campo; modais leves', () => {
  const html = read('tarefas.html');
  assert.ok(!/Prazo[^<]*<em/.test(html.replace(/<i [^>]*><\/i>\s*/g, '')) || !html.includes('fa-calendar-day'));
  assert.ok(!html.includes('fa-calendar-day'));
  assert.ok(!read('src/assets/scripts/Kanban/KanbanCard.js').includes('fa-calendar-day'));
  assert.match(read('src/assets/scripts/Kanban/KanbanPage.js'), /dueInput\.showPicker\(\)/);
  const css = read('src/assets/styles/kanban.css');
  assert.match(css, /\.page-kanban \.modal-overlay \{ backdrop-filter: none/);
  assert.match(css, /\.perf-lite \.modal/);
  assert.match(read('src/assets/scripts/Kanban/KanbanBoard.js'), /isDragging\(\) \|\| isModalBusy\(\)/);
});

test('card: sem foco no título ao abrir, Tags sobre o card, Esc fecha só o de cima, carregando e hover simples', () => {
  const page = read('src/assets/scripts/Kanban/KanbanPage.js');
  assert.match(page, /if \(!task\) \{ \$\('kbTaskSummary'\)\.focus\(\); return; \}/);
  assert.doesNotMatch(page, /\$\('kbTaskManageTags'\)\.addEventListener\('click', \(\) => \{ closeModal/);
  assert.match(page, /topFirst\.find\(id => isOpen\(\$\(id\)\)\)/);
  assert.match(page, /function commentsSkeletonHtml/);
  assert.match(page, /data-retry-comments/);
  const css = read('src/assets/styles/kanban.css');
  assert.match(css, /\.kb-skel::after/);
  assert.match(css, /@media \(hover: hover\) \{\s*\.kb-card:hover \.kb-card-body \{ border-color/);
  assert.doesNotMatch(css, /\.kb-card:hover \.kb-card-body \{[^}]*translateY/);
  assert.match(css, /#kbTagsModal \{ z-index: 1100; \}/);
});

test('seletor: botão antes do select (clique no rótulo abre o certo); barra de carregamento; sem blur', () => {
  const sel = read('src/assets/scripts/Kanban/KanbanSelect.js');
  assert.ok(sel.indexOf('wrap.appendChild(trigger);') < sel.indexOf('wrap.appendChild(select);'));
  assert.match(read('src/assets/scripts/Kanban/KanbanPage.js'), /function setModalLoading/);
  const css = read('src/assets/styles/kanban.css');
  assert.match(css, /\.kb-task-modal\.is-loading::before/);
  assert.match(css, /\.page-kanban \.modal-overlay \{ backdrop-filter: none/);
  assert.match(css, /\.perf-lite \.modal-overlay \{[^}]*backdrop-filter: none/);
});

test('prazo: tag Concluído deixa o prazo verde e sem aviso de vencimento', () => {
  const src = read('src/assets/scripts/Kanban/KanbanCard.js');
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
  assert.match(read('src/assets/styles/kanban.css'), /\.kb-due--done \{ color: #12864e/);
});
