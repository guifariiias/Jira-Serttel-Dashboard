'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getConfig, effectiveDataSource, isJiraConfigured, publicSummary } = require('../../api/_lib/jira/config');
const { createJiraClient } = require('../../api/_lib/jira/client');
const { createJiraServices } = require('../../api/_lib/jira');
const { buildJql } = require('../../api/_lib/jira/issues');
const T = require('../../api/_lib/jira/transformers');
const { withRoute } = require('../../api/_lib/jira/http');
const { json, fakeFetch, mockRes, cfgWith, jiraIssue } = require('./helpers');

const noSleep = async () => {};

// ---------------------------------------------------------------- configuração
test('config: sem variáveis => fonte local e nenhuma credencial exigida', () => {
  const cfg = getConfig({});
  assert.equal(cfg.dataSource, 'local');
  assert.equal(isJiraConfigured(cfg), false);
  assert.equal(effectiveDataSource(cfg), 'local');
});
test('config: valor inválido de TICKET_DATA_SOURCE cai para local', () => {
  assert.equal(getConfig({ TICKET_DATA_SOURCE: 'banana' }).dataSource, 'local');
});
test('config: TICKET_DATA_SOURCE=jira sem credenciais continua efetivamente local', () => {
  const cfg = getConfig({ TICKET_DATA_SOURCE: 'jira' });
  assert.equal(cfg.dataSource, 'jira');
  assert.equal(effectiveDataSource(cfg), 'local');
});
test('config: jira + credenciais => fonte efetiva jira; IDs de desk e fila são separados', () => {
  const cfg = cfgWith();
  assert.equal(effectiveDataSource(cfg), 'jira');
  assert.equal(cfg.jira.serviceDeskId, '5');
  assert.equal(cfg.jira.queueId, '74');
});
test('config: base URL não-https é rejeitada; IDs não numéricos são ignorados', () => {
  const cfg = cfgWith({ JIRA_BASE_URL: 'http://x.atlassian.net', JIRA_QUEUE_ID: '74; DROP' });
  assert.equal(cfg.jira.baseUrl, '');
  assert.equal(cfg.jira.queueId, null);
});
test('config: resumo público não contém segredos', () => {
  const s = JSON.stringify(publicSummary(cfgWith()));
  assert.ok(!s.includes('SECRET-TOKEN-123') && !s.includes('bot@example.com'));
});

// ---------------------------------------------------------------- transformers
test('transformers: formato interno preservado e referência Jira separada', () => {
  const out = T.toInternalIssue(jiraIssue(7312, { components: [{ name: 'CTB' }] }), cfgWith());
  assert.deepEqual(Object.keys(out).slice(0, 8),
    ['chave', 'resumo', 'setor', 'relator', 'prioridade', 'resolucao', 'criado', 'atualizado']);
  assert.equal(out.chave, 'TOTSVC-7312');
  assert.equal(out.setor, 'CTB');
  assert.equal(out.prioridade, 'Alta');            // High -> Alta
  assert.equal(out.resolucao, 'Pendente');          // sem resolução
  assert.equal(out.criado, '2026-01-05');           // data local, sem deslocar por UTC
  assert.equal(out.jira.id, '17312');
  assert.equal(out.jira.url, 'https://example.atlassian.net/browse/TOTSVC-7312');
});
test('transformers: campos ausentes/nulos não quebram', () => {
  const out = T.toInternalIssue({ key: 'TOTSVC-1', fields: {} }, cfgWith());
  assert.equal(out.resumo, ''); assert.equal(out.relator, ''); assert.equal(out.criado, '');
  assert.equal(T.toInternalIssue({}, cfgWith()).chave, '');
});
test('transformers: prioridade em português passa direto; desconhecida é mantida; mapa customizado vence', () => {
  assert.equal(T.mapPriority('Gravíssima'), 'Gravíssima');
  assert.equal(T.mapPriority('Highest'), 'Crítica');
  assert.equal(T.mapPriority('Urgente'), 'Urgente');
  assert.equal(T.mapPriority('Highest', { highest: 'Gravíssima' }), 'Gravíssima');
});
test('transformers: setor via campo customizado (string, objeto e lista)', () => {
  const cfg = cfgWith({ JIRA_SECTOR_FIELD_ID: 'customfield_10050' });
  const mk = v => T.toInternalIssue({ key: 'TOTSVC-1', fields: { customfield_10050: v } }, cfg).setor;
  assert.equal(mk('TIC'), 'TIC'); assert.equal(mk({ value: 'DP' }), 'DP'); assert.equal(mk([{ value: 'A' }, { value: 'B' }]), 'A, B');
});
test('transformers: ADF vira texto e comentários não expõem e-mail', () => {
  const adf = { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Olá ' }, { type: 'mention', attrs: { text: '@Lucas' } }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item' }] }] }] }
  ] };
  assert.equal(T.adfToText(adf).trim(), 'Olá @Lucas\n- item');
  const c = T.toInternalComment({ id: '1', author: { displayName: 'Ana', emailAddress: 'ana@x.com' }, body: adf, created: 'c' });
  assert.equal(c.autor, 'Ana'); assert.ok(!JSON.stringify(c).includes('ana@x.com'));
});
test('transformers: SLA', () => {
  const sla = T.toInternalSla({ values: [{ id: '1', name: 'Resolução', completedCycles: [{ breached: true }, { breached: false }],
    ongoingCycle: { breached: false, paused: false, remainingTime: { millis: 5000 } } }] });
  assert.equal(sla[0].ciclosEstourados, 1); assert.equal(sla[0].emAndamento.restanteMs, 5000);
});

// ---------------------------------------------------------------- cliente HTTP
test('client: envia Basic auth, somente GET, e monta a URL com query', async () => {
  const f = fakeFetch([json({ ok: true })]);
  const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: noSleep });
  await client.request('/rest/api/3/myself', { query: { a: 1, b: undefined, c: ['x', 'y'] } });
  assert.equal(f.calls[0].init.method, 'GET');
  assert.equal(f.calls[0].init.headers.Authorization, 'Basic ' + Buffer.from('bot@example.com:SECRET-TOKEN-123').toString('base64'));
  assert.equal(f.calls[0].url, 'https://example.atlassian.net/rest/api/3/myself?a=1&c=x%2Cy');
});
test('client: recusa métodos de escrita e caminhos fora de /rest/', async () => {
  const f = fakeFetch([json({})]);
  const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: noSleep });
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    await assert.rejects(client.request('/rest/api/3/issue', { method }), { code: 'write_disabled' });
  }
  await assert.rejects(client.request('https://evil.com/x'), { code: 'internal' });
  assert.equal(f.calls.length, 0);
});
test('client: sem credenciais => not_configured, sem chamar a rede', async () => {
  const f = fakeFetch([json({})]);
  const client = createJiraClient(getConfig({}), { fetchImpl: f });
  await assert.rejects(client.request('/rest/api/3/myself'), { code: 'not_configured' });
  assert.equal(f.calls.length, 0);
});
test('client: 429 respeita Retry-After e tenta de novo', async () => {
  const waits = [];
  const f = fakeFetch([json({}, 429, { 'retry-after': '2' }), json({ ok: 1 })]);
  const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: async ms => waits.push(ms) });
  assert.deepEqual(await client.request('/rest/api/3/myself'), { ok: 1 });
  assert.deepEqual(waits, [2000]);
});
test('client: 429 persistente => rate_limited com retryAfter', async () => {
  const f = fakeFetch([json({}, 429, { 'retry-after': '1' })]);
  const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: noSleep });
  await assert.rejects(client.request('/rest/api/3/myself'), e => e.code === 'rate_limited' && e.retryAfter === 1);
  assert.equal(f.calls.length, 3); // 1 + 2 retentativas
});
test('client: 503 tenta de novo e depois falha com erro genérico', async () => {
  const f = fakeFetch([json({ errorMessages: ['detalhe interno SECRET'] }, 503)]);
  const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: noSleep });
  await assert.rejects(client.request('/rest/api/3/myself'), e => e.code === 'upstream_unavailable' && !e.publicMessage.includes('SECRET'));
  assert.equal(f.calls.length, 3);
});
test('client: 401/403/404 mapeados sem retentativa', async () => {
  for (const [status, code] of [[401, 'jira_auth_failed'], [403, 'jira_forbidden'], [404, 'not_found']]) {
    const f = fakeFetch([json({}, status)]);
    const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: noSleep });
    await assert.rejects(client.request('/rest/api/3/myself'), { code });
    assert.equal(f.calls.length, 1);
  }
});
test('client: falha de rede e timeout viram erros normalizados', async () => {
  const net = createJiraClient(cfgWith({ JIRA_MAX_RETRIES: '1' }), { fetchImpl: fakeFetch([new TypeError('fetch failed')]), sleep: noSleep });
  await assert.rejects(net.request('/rest/api/3/myself'), { code: 'upstream_unavailable' });
  const abort = Object.assign(new Error('x'), { name: 'AbortError' });
  const to = createJiraClient(cfgWith({ JIRA_MAX_RETRIES: '0' }), { fetchImpl: fakeFetch([abort]), sleep: noSleep });
  await assert.rejects(to.request('/rest/api/3/myself'), { code: 'timeout' });
});
test('client: resposta que não é JSON => upstream_invalid_response', async () => {
  const f = fakeFetch([new Response('<html>', { status: 200 })]);
  const client = createJiraClient(cfgWith(), { fetchImpl: f, sleep: noSleep });
  await assert.rejects(client.request('/rest/api/3/myself'), { code: 'upstream_invalid_response' });
});

// ---------------------------------------------------------------- serviços
test('issues: JQL só com valores validados', () => {
  const cfg = cfgWith();
  assert.equal(buildJql(cfg, { from: '2026-01-01', to: '2026-01-31' }),
    'project = "TOTSVC" AND created >= "2026-01-01" AND created <= "2026-01-31 23:59" ORDER BY created DESC');
  assert.throws(() => buildJql(cfg, { from: '2026-01-01" OR project = "X' }), { code: 'bad_request' });
  assert.throws(() => buildJql(cfgWith({ JIRA_PROJECT_KEY: 'x" OR 1=1' })), { code: 'internal' });
});
test('issues: paginação por nextPageToken, resultado no formato interno', async () => {
  const f = fakeFetch([
    json({ issues: [jiraIssue(1), jiraIssue(2)], nextPageToken: 'T2', isLast: false }),
    json({ issues: [jiraIssue(3)], isLast: true })
  ]);
  const { issues } = createJiraServices(cfgWith(), { fetchImpl: f, sleep: noSleep });
  const all = await issues.fetchAllIssues({ from: '2026-01-01' });
  assert.deepEqual(all.issues.map(i => i.chave), ['TOTSVC-1', 'TOTSVC-2', 'TOTSVC-3']);
  assert.equal(all.pages, 2); assert.equal(all.truncated, false);
  assert.ok(f.calls[1].url.includes('nextPageToken=T2'));
  assert.ok(f.calls[0].url.includes('/rest/api/3/search/jql'));
});
test('issues: maxPages limita a varredura e sinaliza truncamento', async () => {
  const f = fakeFetch([json({ issues: [jiraIssue(1)], nextPageToken: 'N', isLast: false })]);
  const { issues } = createJiraServices(cfgWith({ JIRA_MAX_PAGES: '2' }), { fetchImpl: f, sleep: noSleep });
  const all = await issues.fetchAllIssues();
  assert.equal(all.pages, 2); assert.equal(all.truncated, true);
});
test('issues: detalhe valida chave e projeto; inclui comentários, transições e SLA (SLA falho vira aviso)', async () => {
  const f = fakeFetch([
    json(jiraIssue(10, { attachment: [{ id: 'a1', filename: 'x.png', mimeType: 'image/png', size: 10, content: 'https://secret/url' }] })),
    json({ comments: [{ id: '1', author: { displayName: 'Ana' }, body: 'oi' }], total: 1 }),
    json({ transitions: [{ id: '31', name: 'Concluir', to: { name: 'Done', statusCategory: { key: 'done' } } }] }),
    json({}, 404)
  ]);
  const { issues } = createJiraServices(cfgWith(), { fetchImpl: f, sleep: noSleep });
  const out = await issues.getIssue('TOTSVC-10', { include: ['comments', 'transitions', 'sla'] });
  assert.equal(out.anexos[0].nome, 'x.png'); assert.ok(!JSON.stringify(out).includes('secret/url'));
  assert.equal(out.comentarios[0].texto, 'oi');
  assert.equal(out.transicoes[0].para.category, 'done');
  assert.deepEqual(out.avisos, ['sla_indisponivel']);
  await assert.rejects(issues.getIssue('../etc/passwd'), { code: 'bad_request' });
  await assert.rejects(issues.getIssue('OUTRO-1'), { code: 'not_found' });
});
test('servicedesk: IDs de desk e fila vêm de config separada e são validados', async () => {
  const f = fakeFetch([json({ values: [{ id: '1', key: 'TOTSVC-1', fields: { summary: 's' } }], isLastPage: false })]);
  const { serviceDesk } = createJiraServices(cfgWith(), { fetchImpl: f, sleep: noSleep });
  const out = await serviceDesk.listQueueIssues({ start: 0, limit: 10 });
  assert.ok(f.calls[0].url.includes('/servicedesk/5/queue/74/issue'));
  assert.equal(f.calls[0].init.headers['X-ExperimentalApi'], 'opt-in');
  assert.equal(out.page.isLast, false); assert.equal(out.page.next, 10);
  await assert.rejects(serviceDesk.listQueues({ serviceDeskId: '5/../9' }), { code: 'bad_request' });
  const bare = createJiraServices(cfgWith({ JIRA_SERVICE_DESK_ID: '' }), { fetchImpl: f }).serviceDesk;
  await assert.rejects(bare.listQueues(), { code: 'not_configured' });
});

// ---------------------------------------------------------------- rotas / autenticação
const authOk = json({ id: 'u1', email: 'a@serttel.com.br' });
const req = (over = {}) => ({ method: 'GET', headers: { authorization: 'Bearer tok.en' }, query: {}, ...over });

test('rota: sem token => 401; token inválido => 401; Jira nunca é chamado', async () => {
  const jira = fakeFetch([json({})]);
  const route = withRoute(async ({ jira: j }) => j().client.request('/rest/api/3/myself'));
  let res = mockRes();
  await route(req({ headers: {} }), res, { config: cfgWith(), authFetch: fakeFetch([authOk]), jiraFetch: jira });
  assert.equal(res.statusCode, 401);
  res = mockRes();
  await route(req(), res, { config: cfgWith(), authFetch: fakeFetch([json({}, 401)]), jiraFetch: jira });
  assert.equal(res.statusCode, 401);
  assert.equal(jira.calls.length, 0);
});
test('rota: métodos de escrita => 405 antes de qualquer outra coisa', async () => {
  const route = withRoute(async () => ({ ok: true }));
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const res = mockRes();
    await route(req({ method }), res, { config: cfgWith(), authFetch: fakeFetch([authOk]) });
    assert.equal(res.statusCode, 405);
  }
});
test('rota: sem config de auth do Supabase falha fechada (503)', async () => {
  const res = mockRes();
  await withRoute(async () => ({ ok: true }))(req(), res, { config: getConfig({}), authFetch: fakeFetch([authOk]) });
  assert.equal(res.statusCode, 503);
});
test('rota: filtro opcional por domínio de e-mail => 403', async () => {
  const res = mockRes();
  await withRoute(async () => ({ ok: true }))(req(), res,
    { config: cfgWith({ JIRA_ALLOWED_EMAIL_DOMAINS: 'outra.com' }), authFetch: fakeFetch([authOk]) });
  assert.equal(res.statusCode, 403);
});
test('rota: erros do Jira chegam ao cliente sem detalhes sensíveis; 429 devolve Retry-After', async () => {
  const route = withRoute(async ({ jira }) => jira().client.request('/rest/api/3/myself'));
  let res = mockRes();
  await route(req(), res, { config: cfgWith(), authFetch: fakeFetch([authOk]),
    jiraFetch: fakeFetch([json({ detail: 'SECRET-TOKEN-123 bot@example.com' }, 401)]), sleep: noSleep });
  assert.equal(res.statusCode, 502);
  assert.ok(!res.body.includes('SECRET') && !res.body.includes('bot@example.com') && !res.body.includes('atlassian'));
  res = mockRes();
  await route(req(), res, { config: cfgWith(), authFetch: fakeFetch([authOk]),
    jiraFetch: fakeFetch([json({}, 429, { 'retry-after': '3' })]), sleep: noSleep });
  assert.equal(res.statusCode, 429); assert.equal(res.headers['retry-after'], '3');
});
test('rota: erro inesperado vira 500 genérico', async () => {
  const res = mockRes();
  await withRoute(async () => { throw new Error('boom SECRET'); })(req(), res, { config: cfgWith(), authFetch: fakeFetch([authOk]) });
  assert.equal(res.statusCode, 500); assert.ok(!res.body.includes('boom'));
});
test('rotas reais: /source é local por padrão; /health sem credenciais; /issues sem Jira => 503', async () => {
  const deps = { config: getConfig({ SUPABASE_URL: 'https://abc123.supabase.co', SUPABASE_ANON_KEY: 'k' }), authFetch: fakeFetch([authOk]) };
  let res = mockRes(); await require('../../api/jira/source.js')(req(), res, deps);
  assert.deepEqual(res.json(), { source: 'local', requested: 'local', jiraConfigured: false });
  res = mockRes(); await require('../../api/jira/health.js')(req({ query: { probe: '1' } }), res, deps);
  assert.equal(res.statusCode, 200); assert.equal(res.json().probe, undefined);
  res = mockRes(); await require('../../api/jira/issues.js')(req(), res, deps);
  assert.equal(res.statusCode, 503); assert.equal(res.json().error.code, 'not_configured');
});
test('rotas reais: /health?probe=1 com credenciais válidas e inválidas', async () => {
  const ok = mockRes();
  await require('../../api/jira/health.js')(req({ query: { probe: '1' } }), ok,
    { config: cfgWith(), authFetch: fakeFetch([authOk]), jiraFetch: fakeFetch([json({ accountId: 'x' })]) });
  assert.deepEqual(ok.json().probe, { ok: true });
  const bad = mockRes();
  await require('../../api/jira/health.js')(req({ query: { probe: '1' } }), bad,
    { config: cfgWith(), authFetch: fakeFetch([authOk]), jiraFetch: fakeFetch([json({}, 401)]), sleep: noSleep });
  assert.deepEqual(bad.json().probe, { ok: false, code: 'jira_auth_failed' });
  assert.ok(!bad.body.includes('SECRET-TOKEN-123'));
});
test('rotas reais: /issues/[key] e /servicedesk', async () => {
  const d = (jiraFetch) => ({ config: cfgWith(), authFetch: fakeFetch([authOk]), jiraFetch, sleep: noSleep });
  let res = mockRes();
  await require('../../api/jira/issues/[key].js')(req({ query: { key: 'TOTSVC-9' } }), res, d(fakeFetch([json(jiraIssue(9))])));
  assert.equal(res.json().chave, 'TOTSVC-9');
  res = mockRes();
  await require('../../api/jira/servicedesk.js')(req({ query: { resource: 'nope' } }), res, d(fakeFetch([json({})])));
  assert.equal(res.statusCode, 400);
});
