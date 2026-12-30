'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const handler = require('../api/cron/kanban-deadline-emails');

const now = Date.parse('2026-12-11T19:00:00Z');
const delivery = {
  id: '2efd0cda-1e41-4cdd-98c5-535ce2dc3152',
  claim_token: '86a60748-79a7-4876-948b-652d96c2acd9',
  task_id: 'dd6372a0-c10e-4b37-880f-42bbbd22490d',
  task_key: 'TASK-19',
  title: 'Publicar relatório',
  due_at: '2026-12-12T02:59:00Z',
  recipient: 'equipe@example.com',
  attempts: 1
};
const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-role',
  RESEND_API_KEY: 'test-key',
  KANBAN_DEADLINE_CRON_SECRET: 'test-secret',
  KANBAN_DEADLINE_BOARD_URL: 'https://dashboard.example/tarefas',
  KANBAN_DEADLINE_FROM: 'Dashboard <avisos@example.com>'
};

async function invoke(fetchImpl, authorization = 'Bearer test-secret', settings = env) {
  const response = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
  await handler({ method: 'POST', headers: { authorization } }, response, {
    env: settings, fetchImpl, now: () => now, sleep: async () => {}
  });
  return response;
}

test('rejeita credenciais inválidas antes de acessar serviços', async () => {
  const response = await invoke(() => assert.fail('requisição externa inesperada'), 'Bearer wrong');
  assert.equal(response.statusCode, 401);
});

test('envia ao destinatário reclamado, inclui o link e grava o ID do provedor', async () => {
  let claimed = false;
  let prepared;
  const response = await invoke(async (url, request) => {
    const { pathname, searchParams } = new URL(url);
    const body = JSON.parse(request.body);
    switch (pathname) {
      case '/rest/v1/rpc/claim_kanban_deadline_email':
        if (claimed) return Response.json([]);
        claimed = true;
        return Response.json([delivery]);
      case '/rest/v1/rpc/prepare_kanban_deadline_email':
        assert.equal(body.token, delivery.claim_token);
        prepared = body.body;
        return Response.json([{ request_body: prepared }]);
      case '/emails':
        assert.equal(request.headers['Idempotency-Key'], 'kanban-deadline/' + delivery.id);
        assert.deepEqual(body, prepared);
        assert.deepEqual(body.to, [delivery.recipient]);
        assert.match(body.text, /TASK-19 · Publicar relatório/);
        assert.match(body.text, /11\/12\/2026,? 23:59/);
        assert.match(body.text, /7 h e 59 min/);
        assert.ok(body.text.includes('https://dashboard.example/tarefas#t-' + delivery.task_id));
        return Response.json({ id: 'provider-id' });
      case '/rest/v1/kanban_deadline_email_deliveries':
        assert.equal(searchParams.get('claim_token'), 'eq.' + delivery.claim_token);
        assert.equal(request.method, 'PATCH');
        assert.equal(body.status, 'sent');
        assert.equal(body.provider_message_id, 'provider-id');
        assert.equal(body.sent_at, new Date(now).toISOString());
        assert.equal(body.request_body, null);
        return Response.json([{ id: delivery.id }]);
      default:
        assert.fail(pathname);
    }
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.sent, 1);
});

test('ignora o envio quando a tarefa deixa de ser elegível após a reserva', async () => {
  let claimed = false;
  const response = await invoke(async url => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/claim_kanban_deadline_email') && !claimed) {
      claimed = true;
      return Response.json([delivery]);
    }
    assert.match(pathname, /^\/rest\/v1\/rpc\//);
    return Response.json([]);
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.skipped, 1);
  assert.equal(response.body.sent, 0);
});

test('respeita o retry-after e usa o conteúdo já registrado ao repetir o envio', async t => {
  t.mock.method(console, 'warn', () => {});
  const previousPayload = { to: [delivery.recipient], text: 'Conteúdo da primeira tentativa' };
  const response = await invoke(async (url, request) => {
    const body = JSON.parse(request.body);
    switch (new URL(url).pathname) {
      case '/rest/v1/rpc/claim_kanban_deadline_email':
        return Response.json([{ ...delivery, attempts: 2 }]);
      case '/rest/v1/rpc/prepare_kanban_deadline_email':
        return Response.json([{ request_body: previousPayload }]);
      case '/emails':
        assert.deepEqual(body, previousPayload);
        assert.equal(request.headers['Idempotency-Key'], 'kanban-deadline/' + delivery.id);
        return Response.json({}, { status: 429, headers: { 'Retry-After': '900' } });
      case '/rest/v1/kanban_deadline_email_deliveries':
        assert.equal(body.status, 'retry');
        assert.equal(body.last_error, 'resend_http_429');
        assert.equal(body.available_at, new Date(now + 900_000).toISOString());
        assert.equal(Object.hasOwn(body, 'request_body'), false);
        return Response.json([{ id: delivery.id }]);
      default:
        assert.fail(url);
    }
  });
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.retry, 1);
});

const gmailEnv = {
  ...env,
  KANBAN_DEADLINE_PROVIDER: 'gmail',
  KANBAN_GMAIL_USER: 'kanban.test@gmail.com',
  KANBAN_GMAIL_CLIENT_ID: 'test-client',
  KANBAN_GMAIL_CLIENT_SECRET: 'test-client-secret',
  KANBAN_GMAIL_REFRESH_TOKEN: 'test-refresh-token'
};

test('o Gmail valida o OAuth antes de reservar tarefas', async () => {
  const response = await invoke(async (url, request) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.equal(request.body.get('grant_type'), 'refresh_token');
    return Response.json({ error: 'invalid_grant' }, { status: 400 });
  }, undefined, gmailEnv);
  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, { error: 'gmail_oauth_unavailable', reason: 'invalid_grant' });
});

for (const scenario of [
  { status: 'sent', expectedHttp: 200, simulateSend: () => Response.json({ id: 'gmail-id' }) },
  { status: 'uncertain', expectedHttp: 503, simulateSend: () => { throw new Error('timeout'); } },
  { status: 'retry', expectedHttp: 503, simulateSend: () => Response.json({}, { status: 429 }) }
]) {
  test(`o Gmail registra ${scenario.status}`, async t => {
    t.mock.method(console, 'warn', () => {});
    let claimed = false;
    let prepared = false;
    const response = await invoke(async (url, request) => {
      const parsed = new URL(url);
      if (parsed.hostname === 'oauth2.googleapis.com') {
        return Response.json({ access_token: 'test-token', scope: 'https://www.googleapis.com/auth/gmail.send' });
      }
      const body = JSON.parse(request.body);
      switch (parsed.pathname) {
        case '/rest/v1/rpc/claim_kanban_deadline_email':
          if (claimed) return Response.json([]);
          claimed = true;
          return Response.json([delivery]);
        case '/rest/v1/rpc/prepare_kanban_deadline_gmail':
          prepared = true;
          assert.equal(body.body.from, `Serttel <${gmailEnv.KANBAN_GMAIL_USER}>`);
          return Response.json([{ request_body: body.body }]);
        case `/gmail/v1/users/${encodeURIComponent(gmailEnv.KANBAN_GMAIL_USER)}/messages/send`: {
          assert.ok(prepared);
          const mime = Buffer.from(body.raw, 'base64url').toString('utf8');
          assert.ok(mime.includes(`From: Serttel <${gmailEnv.KANBAN_GMAIL_USER}>`));
          assert.match(mime, /To: equipe@example.com/);
          assert.ok(mime.includes('<kanban-deadline-' + delivery.id + '@gmail.com>'));
          return scenario.simulateSend();
        }
        case '/rest/v1/kanban_deadline_email_deliveries':
          assert.equal(parsed.searchParams.get('status'), 'eq.uncertain');
          assert.equal(body.status, scenario.status);
          if (scenario.status === 'sent') assert.equal(body.provider_message_id, 'gmail-id');
          if (scenario.status === 'uncertain') assert.equal(body.last_error, 'gmail_no_response');
          if (scenario.status === 'retry') assert.equal(body.available_at, new Date(now + 300_000).toISOString());
          return Response.json([{ id: delivery.id }]);
        default:
          assert.fail(parsed.pathname);
      }
    }, undefined, gmailEnv);
    assert.equal(response.statusCode, scenario.expectedHttp);
    assert.equal(response.body[scenario.status], 1);
  });
}
