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
test('páginas protegidas não têm mais modal de login e não referenciam o formulário antigo', () => {
  for (const f of ['index.html', 'kanban.html']) assert.ok(!/accessOverlay|accessForm|access-card/.test(read(f)), f);
  for (const f of ['src/assets/scripts/app.js', 'src/assets/scripts/Kanban/KanbanPage.js', 'src/assets/scripts/Access.js'])
    assert.ok(!/accessForm|accessEmail|accessPassword|accessOverlay/.test(read(f)), f);
});
test('login.html: independente (sem Access.js/modal) e sem nenhuma opção de senha', () => {
  const html = read('login.html');
  assert.ok(!/Access\.js|access-overlay|class="modal/.test(html));
  for (const s of ['Supabase.js', 'Auth.js', 'Login.js']) assert.ok(html.includes(s), s);
  assert.ok(!/type="password"|loginForm|forgotForm|resetForm|goPassword|goForgot|Entrar com senha/i.test(html));
});
test('vercel.json só adiciona o alias /login', () => {
  assert.deepEqual(JSON.parse(read('vercel.json')), { rewrites: [{ source: '/login', destination: '/login.html' }] });
});
test('Auth.js: link mágico só para cadastrados, e sem login/recuperação por senha', () => {
  const cur = read('src/assets/scripts/Auth.js');
  assert.match(cur, /shouldCreateUser:\s*false/);
  assert.match(cur, /async function sendMagicLink/);
  assert.match(cur, /notRegistered:\s*true/);
  assert.ok(!/signInWithPassword|resetPasswordForEmail|signInWithEmail|sendPasswordReset/.test(cur));
});
test('Auth.js: e-mail não cadastrado NÃO é tratado como sucesso', () => {
  const cur = read('src/assets/scripts/Auth.js');
  assert.ok(!/not allowed for otp[^\n]*return \{ ok: true \}/.test(cur));
});
test('readStoredNext: expira em 1 h e passa por safeNext', () => {
  const now = 10_000_000;
  assert.equal(L.readStoredNext(JSON.stringify({ next: 'kanban.html#arquivadas', t: now - 1000 }), now), 'kanban.html#arquivadas');
  assert.equal(L.readStoredNext(JSON.stringify({ next: 'kanban.html', t: now - 3_700_000 }), now), 'index.html');
  assert.equal(L.readStoredNext(JSON.stringify({ next: 'https://evil.com', t: now - 1000 }), now), 'index.html');
  assert.equal(L.readStoredNext('lixo', now), 'index.html');
});
test('login.html: link de acesso é a única forma de entrar', () => {
  const html = read('login.html');
  assert.match(html, /<section id="viewMagic"[^>]*>/);
  for (const id of ['magicForm', 'magicEmail', 'magicSent', 'magicResend', 'magicChange']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!/viewLogin|viewForgot|viewReset/.test(html));
  const js = read('src/assets/scripts/Login.js');
  assert.ok(!/signInWithEmail|sendPasswordReset|PASSWORD_RECOVERY|updateUser/.test(js));
});
