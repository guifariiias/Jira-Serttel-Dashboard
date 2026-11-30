'use strict';
// Verificações estáticas: sem segredos no frontend e todos os scripts existentes continuam compilando.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]);

test('nenhum segredo/variável privada do Jira aparece no frontend (HTML, src/)', () => {
  const frontend = [...walk(path.join(ROOT, 'src')), path.join(ROOT, 'index.html'), path.join(ROOT, 'tarefas.html')];
  const forbidden = /JIRA_API_TOKEN|JIRA_EMAIL|api\.atlassian\.com|process\.env|Basic\s+[A-Za-z0-9+/=]{20,}/;
  frontend.filter(f => /\.(js|html|css)$/.test(f)).forEach(f => {
    assert.ok(!forbidden.test(fs.readFileSync(f, 'utf8')), `possível segredo em ${path.relative(ROOT, f)}`);
  });
});
test('todos os scripts do frontend (inclusive o novo) compilam', () => {
  walk(path.join(ROOT, 'src/assets/scripts')).filter(f => f.endsWith('.js')).forEach(f => {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f }), f);
  });
});
test('index.html e tarefas.html não carregam os módulos novos (comportamento atual intacto)', () => {
  ['index.html', 'tarefas.html'].forEach(f => {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/TicketDataSource|api\/jira/.test(html), f);
  });
});
test('migração nova é aditiva (sem DROP/DELETE/TRUNCATE/UPDATE) e o rollback fica fora de migrations/', () => {
  const up = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261026_kanban_tasks_jira_reference.sql'), 'utf8')
    .split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.ok(!/\b(DROP|DELETE|TRUNCATE|UPDATE)\b/i.test(up));
  assert.ok(fs.existsSync(path.join(ROOT, 'supabase/rollback/20261026_kanban_tasks_jira_reference_down.sql')));
});
test('.env.example não contém valores secretos', () => {
  const env = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  assert.match(env, /^JIRA_API_TOKEN=\s*(#.*)?$/m);
  assert.match(env, /^TICKET_DATA_SOURCE=local/m);
});
