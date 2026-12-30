'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../../api/auth/email-login.js');
const ip = require('../../api/_lib/emailLogin/ip');
const { mockRes } = require('../jira/helpers');

const OK_IP = '203.0.113.10';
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


for (const [name, request] of Object.entries({
  'status': { method: 'GET' }, 'status com parâmetros': {method: 'GET', query:{email:'test@example.invalid'}},
  'IP autorizado legado': {headers:{'x-vercel-forwarded-for':OK_IP}},
  'fora da rede': {headers:{'x-vercel-forwarded-for':'192.0.2.14'}},
  'origem externa': {headers:{origin:'https://example.invalid'}},
  'corpo vazio': {body:null}, 'JSON inválido': {body:'{'}, 'sem credenciais': {body:{}},
  'e-mail normalizado': {body:{email:' TEST@example.invalid '}},
  'e-mail desconhecido': {body:{email:'unknown@example.invalid'}}, 'token antigo': {body:{token:'retired'}}, 'HEAD': {method:'HEAD'}, 'PUT': {method:'PUT'},
  'OPTIONS': {method:'OPTIONS'}, 'DELETE': {method:'DELETE'}
})) {
  test('login por e-mail aposentado — '+name, async () => {
    for (const enabled of ['true','false']) {
      const res=mockRes();
      let calls=0;
      await handler({method:'POST',headers:{},body:{email:'test@example.invalid'},...request},res,{
        env:{EMAIL_ONLY_LOGIN:enabled,LOGIN_ALLOWED_IPS:OK_IP,VERCEL:'1'},fetchImpl:()=>{calls++;throw Error('network');}
      });
      assert.equal(calls,0);
      assert.equal(res.headers['cache-control'],'no-store');
      assert.equal(res.headers['set-cookie'],undefined);
      assert.equal(res.statusCode,request.method==='GET'?200:410);
      assert.deepEqual(res.json(),request.method==='GET'?{enabled:false}:{error:{code:'disabled',message:'Entre com sua senha na página de login.'}});
    }
  });
}
test('lookup legado não pode ser invocado pela API',()=>{
  const sql=fs.readFileSync(path.join(__dirname,'../../database/baseline/20261230_schema.sql'),'utf8');
  assert.match(sql,/revoke all on function email_login_lookup\(text\) from public, anon, authenticated, service_role/i);
  assert.doesNotMatch(sql,/grant execute on function (public\.)?email_login_lookup/i);
});
