'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../public/assets/scripts/Login.js');
const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('safeNext: só aceita index.html/tarefas.html (com âncora simples)', () => {
  assert.equal(L.safeNext('tarefas.html#arquivadas'), 'tarefas.html#arquivadas');
  assert.equal(L.safeNext('index.html'), 'index.html');
  for (const bad of ['https://evil.com', '//evil.com', 'javascript:alert(1)', '../tarefas.html', 'index.html?x=1', 'login.html', '', null, undefined, 42]) {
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
  for (const f of ['public/index.html', 'public/tarefas.html']) assert.ok(!/accessOverlay|accessForm|access-card/.test(read(f)), f);
  for (const f of ['public/assets/scripts/app.js', 'public/assets/scripts/Kanban/KanbanPage.js', 'public/assets/scripts/Access.js'])
    assert.ok(!/accessForm|accessEmail|accessPassword|accessOverlay/.test(read(f)), f);
});
test('login.html: independente (sem Access.js/modal) e com opção de senha', () => {
  const html = read('public/login.html');
  assert.ok(!/Access\.js|access-overlay|class="modal/.test(html));
  for (const s of ['Supabase.js', 'Auth.js', 'Login.js']) assert.ok(html.includes(s), s);
  assert.match(html, /<section id="viewLogin"[^>]*>/);
  assert.match(html, /type="password"[^>]*autocomplete="current-password"|autocomplete="current-password"[^>]*type="password"/);
  for (const id of ['loginForm', 'loginEmail', 'loginPassword', 'loginSubmit', 'loginEye', 'goPassword', 'goMagic']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!/forgotForm|resetForm|viewForgot|viewReset/.test(html)); // recuperação de senha continua fora (use o link de acesso)
});
test('vercel.json: URLs sem extensão (cleanUrls)', () => {
  assert.equal(JSON.parse(read('vercel.json')).cleanUrls, true);
});
test('Auth.js: link mágico só para cadastrados e login por senha via signInWithPassword', () => {
  const cur = read('public/assets/scripts/Auth.js');
  assert.match(cur, /shouldCreateUser:\s*false/);
  assert.match(cur, /async function sendMagicLink/);
  assert.match(cur, /notRegistered:\s*true/);
  assert.match(cur, /async function signInWithEmail\(email, password\)/);
  assert.match(cur, /signInWithPassword\(\{ email, password \}\)/);
  assert.ok(!/resetPasswordForEmail|sendPasswordReset/.test(cur));
});
test('Auth.js: e-mail não cadastrado NÃO é tratado como sucesso', () => {
  const cur = read('public/assets/scripts/Auth.js');
  assert.ok(!/not allowed for otp[^\n]*return \{ ok: true \}/.test(cur));
});
test('readStoredNext: expira em 1 h e passa por safeNext', () => {
  const now = 10_000_000;
  assert.equal(L.readStoredNext(JSON.stringify({ next: 'tarefas.html#arquivadas', t: now - 1000 }), now), 'tarefas.html#arquivadas');
  assert.equal(L.readStoredNext(JSON.stringify({ next: 'tarefas.html', t: now - 3_700_000 }), now), 'index.html');
  assert.equal(L.readStoredNext(JSON.stringify({ next: 'https://evil.com', t: now - 1000 }), now), 'index.html');
  assert.equal(L.readStoredNext('lixo', now), 'index.html');
});
test('login.html/Login.js: link de acesso e senha como formas de entrar', () => {
  const html = read('public/login.html');
  assert.match(html, /<section id="viewMagic"[^>]*>/);
  for (const id of ['magicForm', 'magicEmail', 'magicSent', 'magicResend', 'magicChange']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!/viewForgot|viewReset/.test(html));
  const js = read('public/assets/scripts/Login.js');
  assert.match(js, /signInWithEmail\(email, password\)/);
  assert.ok(!/sendPasswordReset|PASSWORD_RECOVERY|updateUser/.test(js));
});

test('Login.js: isCapsLockOn lê o modificador CapsLock do evento', () => {
  assert.equal(L.isCapsLockOn({ getModifierState: k => k === 'CapsLock' }), true);
  assert.equal(L.isCapsLockOn({ getModifierState: () => false }), false);
  assert.equal(L.isCapsLockOn({}), false);
  assert.equal(L.isCapsLockOn(null), false);
});
test('login.html: aviso de Caps Lock e olho animado presentes', () => {
  const html = read('public/login.html');
  for (const id of ['loginPwField', 'loginCapsLive', 'loginEye']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /class="lg-eye-closed"/);
  assert.match(html, /class="lg-eye-open"/);
  const css = read('public/assets/styles/login.css');
  assert.match(css, /\.lg-field\.is-caps/); assert.match(html, /class="lg-caps-tag"/);
  assert.match(css, /prefers-reduced-motion/);
});
