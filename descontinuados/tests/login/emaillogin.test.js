'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../../api/auth/email-login.js');
const ip = require('../../api/_lib/emailLogin/ip');
const { mockRes } = require('../jira/helpers');

const ENV = {
  VERCEL: '1', EMAIL_ONLY_LOGIN: 'true', SUPABASE_URL: 'https://abc123.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'SERVICE-ROLE-SECRET', LOGIN_ALLOWED_IPS: '203.0.113.10, 198.51.100.0/24'
};
const OK_IP = '203.0.113.10';

// Supabase falso e com estado: usuários, auditoria (com contagem por filtro) e generate_link.
function fakeSupabase({ users = { 'ana@serttel.com.br': 'uid-ana' }, flat = false, auditFails = false, lookupFails = false } = {}) {
  const rows = []; const calls = [];
  const fn = async (url, init = {}) => {
    const u = new URL(url); calls.push({ path: u.pathname, init });
    const json = (b, s = 200, h = {}) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json', ...h } });
    if (u.pathname === '/rest/v1/email_login_audit' && init.method === 'GET') {
      const p = u.searchParams;
      const n = rows.filter(r =>
        (!p.get('ip') || r.ip === p.get('ip').replace('eq.', '')) &&
        (!p.get('email') || r.email === p.get('email').replace('eq.', '')) &&
        (p.get('outcome') !== 'neq.success' || r.outcome !== 'success')).length;
      return new Response('[]', { status: 206, headers: { 'content-range': `0-0/${n}` } });
    }
    if (u.pathname === '/rest/v1/email_login_audit' && init.method === 'POST') {
      if (auditFails) return json({}, 500);
      rows.push(JSON.parse(init.body)); return new Response(null, { status: 201 });
    }
    if (u.pathname === '/rest/v1/rpc/email_login_lookup') {
      if (lookupFails) return json({}, 500);
      return json(users[JSON.parse(init.body).p_email] || null);
    }
    if (u.pathname === '/auth/v1/admin/generate_link') {
      const props = { hashed_token: 'HASHED-TOKEN', verification_type: 'magiclink', action_link: 'https://x/verify?token=SECRET', email_otp: '123456' };
      return json(flat ? props : { properties: props, user: { id: 'u' } });
    }
    return json({}, 404);
  };
  fn.rows = rows; fn.calls = calls;
  return fn;
}

const req = (over = {}) => ({
  method: 'POST',
  headers: { host: 'app.example.com', 'content-type': 'application/json', 'x-vercel-forwarded-for': OK_IP, ...(over.headers || {}) },
  body: { email: 'ana@serttel.com.br' }, ...over, headers: { host: 'app.example.com', 'content-type': 'application/json', 'x-vercel-forwarded-for': OK_IP, ...(over.headers || {}) }
});
async function call(r, { env = ENV, sb = fakeSupabase() } = {}) {
  const res = mockRes(); await handler(r, res, { env, fetchImpl: sb }); return { res, sb, body: JSON.parse(res.body || '{}') };
}

test('ip: CIDR v4/v6, IPv4 mapeado, entradas inválidas ignoradas e lista vazia nega', () => {
  const l = ip.parseAllowList('203.0.113.10, 198.51.100.0/24, 2001:db8::/32, lixo, 10.0.0.0/99');
  assert.equal(l.length, 3);
  assert.ok(ip.ipAllowed('203.0.113.10', l) && ip.ipAllowed('198.51.100.200', l) && ip.ipAllowed('2001:db8:1::5', l) && ip.ipAllowed('::ffff:203.0.113.10', l));
  assert.ok(!ip.ipAllowed('203.0.113.11', l) && !ip.ipAllowed('198.51.101.1', l) && !ip.ipAllowed('2001:db9::1', l) && !ip.ipAllowed('', l) && !ip.ipAllowed('abc', l));
  assert.ok(!ip.ipAllowed('1.2.3.4', []));
});
test('ip: fora da Vercel o cabeçalho X-Forwarded-For (falsificável) é ignorado', () => {
  const r = { headers: { 'x-forwarded-for': OK_IP, 'x-vercel-forwarded-for': OK_IP }, socket: { remoteAddress: '8.8.8.8' } };
  assert.equal(ip.clientIp(r, {}), '8.8.8.8');
  assert.equal(ip.clientIp(r, { VERCEL: '1' }), OK_IP);
});

test('desligado por padrão: 404 no login e enabled=false no status', async () => {
  const off = { ...ENV, EMAIL_ONLY_LOGIN: '' };
  assert.equal((await call(req(), { env: off })).res.statusCode, 404);
  const s = await call(req({ method: 'GET' }), { env: off });
  assert.deepEqual(s.body, { enabled: false });
});
test('ligado mas sem configuração completa: falha fechada (503) e status false', async () => {
  for (const missing of ['SUPABASE_SERVICE_ROLE_KEY', 'LOGIN_ALLOWED_IPS', 'SUPABASE_URL']) {
    const env = { ...ENV, [missing]: '' };
    const r = await call(req(), { env }); assert.equal(r.res.statusCode, 503, missing); assert.equal(r.sb.calls.length, 0);
    assert.equal((await call(req({ method: 'GET' }), { env })).body.enabled, false);
  }
});
test('status: enabled só para IP da rede permitida; não revela IPs', async () => {
  assert.deepEqual((await call(req({ method: 'GET' }))).body, { enabled: true });
  const out = await call(req({ method: 'GET', headers: { 'x-vercel-forwarded-for': '8.8.8.8' } }));
  assert.deepEqual(out.body, { enabled: false });
});
test('rede não permitida: 403 sem tocar no Supabase', async () => {
  const r = await call(req({ headers: { 'x-vercel-forwarded-for': '8.8.8.8' } }));
  assert.equal(r.res.statusCode, 403); assert.equal(r.body.error.code, 'network_not_allowed'); assert.equal(r.sb.calls.length, 0);
});
test('sucesso: devolve só {token_hash,type}, normaliza o e-mail, audita e usa a chave de serviço só no servidor', async () => {
  const r = await call(req({ body: { email: '  ANA@Serttel.com.br ' } }));
  assert.equal(r.res.statusCode, 200);
  assert.deepEqual(r.body, { token_hash: 'HASHED-TOKEN', type: 'magiclink' });
  assert.ok(!r.res.body.includes('SERVICE-ROLE-SECRET') && !r.res.body.includes('123456') && !r.res.body.includes('action_link'));
  assert.deepEqual(r.sb.rows.map(x => [x.email, x.ip, x.outcome, x.user_id]), [['ana@serttel.com.br', OK_IP, 'success', 'uid-ana']]);
  assert.ok(r.sb.calls.every(c => c.init.headers.apikey === 'SERVICE-ROLE-SECRET'));
  assert.equal(r.res.headers['cache-control'], 'no-store');
});
test('aceita também o formato antigo (sem "properties") do generate_link', async () => {
  const r = await call(req(), { sb: fakeSupabase({ flat: true }) });
  assert.deepEqual(r.body, { token_hash: 'HASHED-TOKEN', type: 'magiclink' });
});
test('e-mail não cadastrado: 403 genérico, auditado, e nenhum token é gerado', async () => {
  const r = await call(req({ body: { email: 'intruso@serttel.com.br' } }));
  assert.equal(r.res.statusCode, 403); assert.equal(r.body.error.code, 'not_allowed');
  assert.ok(!r.sb.calls.some(c => c.path.includes('generate_link')));
  assert.equal(r.sb.rows[0].outcome, 'unknown_user');
});
test('validações: e-mail inválido 400, domínio fora da lista 403, método 405', async () => {
  assert.equal((await call(req({ body: { email: 'abc' } }))).res.statusCode, 400);
  assert.equal((await call(req({ body: {} }))).res.statusCode, 400);
  const r = await call(req({ body: { email: 'x@gmail.com' } }), { env: { ...ENV, EMAIL_LOGIN_ALLOWED_DOMAINS: 'serttel.com.br' } });
  assert.equal(r.res.statusCode, 403); assert.ok(!r.sb.calls.some(c => c.path.includes('generate_link')));
  assert.equal((await call(req({ method: 'PUT' }))).res.statusCode, 405);
  assert.equal((await call(req({ method: 'DELETE' }))).res.statusCode, 405);
});
test('proteção contra uso por outro site: Origin diferente => 403; sem JSON => 415', async () => {
  assert.equal((await call(req({ headers: { origin: 'https://evil.example' } }))).res.statusCode, 403);
  assert.equal((await call(req({ headers: { origin: 'https://app.example.com' } }))).res.statusCode, 200);
  assert.equal((await call(req({ headers: { 'content-type': 'text/plain' } }))).res.statusCode, 415);
});
test('limite por e-mail: 5 falhas e a 6ª tentativa (mesmo válida) é bloqueada com 429', async () => {
  const sb = fakeSupabase({ users: { 'ana@serttel.com.br': 'uid-ana' } });
  sb.rows.push(...Array.from({ length: 5 }, () => ({ email: 'ana@serttel.com.br', ip: '203.0.113.10', outcome: 'unknown_user' })));
  const r = await call(req(), { sb });
  assert.equal(r.res.statusCode, 429); assert.ok(!r.sb.calls.some(c => c.path.includes('generate_link')));
});
test('limite por IP: muitas falhas na rede bloqueiam novas tentativas', async () => {
  const sb = fakeSupabase();
  sb.rows.push(...Array.from({ length: 30 }, (_, i) => ({ email: `x${i}@serttel.com.br`, ip: OK_IP, outcome: 'unknown_user' })));
  assert.equal((await call(req(), { sb })).res.statusCode, 429);
});
test('sucessos repetidos não contam como falha (empresa inteira usa o mesmo IP)', async () => {
  const sb = fakeSupabase();
  sb.rows.push(...Array.from({ length: 15 }, () => ({ email: 'ana@serttel.com.br', ip: OK_IP, outcome: 'success' })));
  assert.equal((await call(req(), { sb })).res.statusCode, 200);
});
test('falha na auditoria ou na consulta: falha fechada, sem token', async () => {
  for (const opts of [{ auditFails: true }, { lookupFails: true }]) {
    const r = await call(req(), { sb: fakeSupabase(opts) });
    assert.equal(r.res.statusCode, 503); assert.ok(!r.res.body.includes('HASHED-TOKEN'));
  }
});
test('Supabase fora do ar => 503 genérico, sem detalhes', async () => {
  const down = async () => { throw new TypeError('fetch failed: SERVICE-ROLE-SECRET'); };
  const res = mockRes(); await handler(req(), res, { env: ENV, fetchImpl: down });
  assert.equal(res.statusCode, 503); assert.ok(!res.body.includes('SERVICE-ROLE-SECRET'));
});
test('migração: função só para service_role, tabela com RLS sem políticas, aditiva', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261027_email_login_support.sql'), 'utf8');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.email_login_lookup\(text\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.email_login_lookup\(text\) TO service_role/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/); assert.ok(!/CREATE POLICY/i.test(sql));
  assert.match(sql, /SECURITY DEFINER[\s\S]*SET search_path = ''/);
  const code = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.ok(!/\b(DROP|DELETE|TRUNCATE|UPDATE)\b/i.test(code));
  assert.ok(fs.existsSync(path.join(__dirname, '../../supabase/rollback/20261027_email_login_support_down.sql')));
});
test('a chave de serviço não aparece em nenhum arquivo do frontend', () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const root = path.join(__dirname, '../..');
  [...walk(path.join(root, 'src')), path.join(root, 'index.html'), path.join(root, 'tarefas.html'), path.join(root, 'login.html')]
    .filter(f => /\.(js|html|css)$/.test(f))
    .forEach(f => assert.ok(!/SERVICE_ROLE|service_role|EMAIL_ONLY_LOGIN|LOGIN_ALLOWED_IPS/.test(fs.readFileSync(f, 'utf8')), f));
});
