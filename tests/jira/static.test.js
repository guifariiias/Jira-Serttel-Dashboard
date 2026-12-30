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
  const frontend = [...walk(path.join(ROOT, 'public')), path.join(ROOT, 'public/index.html'), path.join(ROOT, 'public/tarefas.html')];
  const forbidden = /JIRA_API_TOKEN|JIRA_EMAIL|api\.atlassian\.com|process\.env|Basic\s+[A-Za-z0-9+/=]{20,}/;
  frontend.filter(f => /\.(js|html|css)$/.test(f)).forEach(f => {
    assert.ok(!forbidden.test(fs.readFileSync(f, 'utf8')), `possível segredo em ${path.relative(ROOT, f)}`);
  });
});
test('todos os scripts do frontend (inclusive o novo) compilam', () => {
  walk(path.join(ROOT, 'public/assets/scripts')).filter(f => f.endsWith('.js')).forEach(f => {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f }), f);
  });
});
test('index.html e tarefas.html não carregam os módulos novos (comportamento atual intacto)', () => {
  ['public/index.html', 'public/tarefas.html'].forEach(f => {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/TicketDataSource|api\/jira/.test(html), f);
  });
});
test('integração Jira não exige colunas extras na tabela de tarefas',()=>{
  const sql=fs.readFileSync(path.join(ROOT,'database/baseline/20261230_schema.sql'),'utf8');
  const table=sql.match(/create table public.kanban_tasks \([\s\S]*?\n\);/)[0];
  assert.doesNotMatch(table,/jira_issue_id|jira_key/i);
  assert.match(table,/"task_key" text not null/);
});
test('.env.example não contém valores secretos', () => {
  const env = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  assert.match(env, /^JIRA_API_TOKEN=\s*(#.*)?$/m);
  assert.match(env, /^TICKET_DATA_SOURCE=local/m);
});
