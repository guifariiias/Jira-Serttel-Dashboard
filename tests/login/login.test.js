'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../src/assets/scripts/Login.js');
const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('safeNext: só aceita index.html/kanban.html (com âncora simples)', () => {
  assert.equal(L.safeNext('kanban.html#arquivadas'), 'kanban.html#arquivadas');
  assert.equal(L.safeNext('index.html'), 'index.html');
  for (const bad of ['https://evil.com', '//evil.com', 'javascript:alert(1)', '../kanban.html', 'index.html?x=1', 'login.html', '', null, undefined, 42]) {
    assert.equal(L.safeNext(bad), 'index.html', String(bad));
  }
});
test('isEmail e recentBounces', () => {
  assert.ok(L.isEmail('a@b.com')); assert.ok(!L.isEmail('abc')); assert.ok(!L.isEmail(''));
  const now = 100000;
  assert.equal(L.recentBounces(JSON.stringify([now - 1000, now - 2000, now - 20000]), now), 2);
  assert.equal(L.recentBounces('lixo', now), 0);
  assert.equal(L.recentBounces(null, now), 0);
});
test('translateUpdateError', () => {
  assert.match(L.translateUpdateError({ message: 'New password should be different from the old password.' }), /diferente/);
  assert.match(L.translateUpdateError({ message: 'Auth session missing!' }), /expirou/);
  assert.match(L.translateUpdateError({}), /Tente novamente/);
});
test('páginas protegidas não têm mais modal de login e não referenciam o formulário antigo', () => {
  for (const f of ['index.html', 'kanban.html']) assert.ok(!/accessOverlay|accessForm|access-card/.test(read(f)), f);
  for (const f of ['src/assets/scripts/app.js', 'src/assets/scripts/Kanban/KanbanPage.js', 'src/assets/scripts/Access.js'])
    assert.ok(!/accessForm|accessEmail|accessPassword|accessOverlay/.test(read(f)), f);
});
test('login.html: independente (sem Access.js/modal), com recuperação e scripts de auth existentes', () => {
  const html = read('login.html');
  assert.ok(!/Access\.js|access-overlay|class="modal/.test(html));
  for (const s of ['Supabase.js', 'Auth.js', 'Login.js']) assert.ok(html.includes(s), s);
  for (const id of ['loginForm', 'forgotForm', 'resetForm', 'goForgot']) assert.ok(html.includes(`id="${id}"`), id);
});
test('vercel.json só adiciona o alias /login', () => {
  assert.deepEqual(JSON.parse(read('vercel.json')), { rewrites: [{ source: '/login', destination: '/login.html' }] });
});
test('Auth.js não foi modificado', () => {
  const orig = '/tmp/orig/src/assets/scripts/Auth.js';
  if (fs.existsSync(orig)) assert.equal(read('src/assets/scripts/Auth.js'), fs.readFileSync(orig, 'utf8'));
});
