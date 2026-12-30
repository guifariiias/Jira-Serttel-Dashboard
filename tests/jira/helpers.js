'use strict';
const { getConfig } = require('../../api/_lib/jira/config');

const FULL_ENV = {
  TICKET_DATA_SOURCE: 'jira',
  JIRA_BASE_URL: 'https://example.atlassian.net',
  JIRA_EMAIL: 'bot@example.com',
  JIRA_API_TOKEN: 'SECRET-TOKEN-123',
  JIRA_PROJECT_KEY: 'TOTSVC',
  JIRA_SERVICE_DESK_ID: '5',
  JIRA_QUEUE_ID: '74',
  SUPABASE_URL: 'https://abc123.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key'
};
const cfgWith = (extra = {}) => getConfig({ ...FULL_ENV, ...extra });

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

// fetch falso: responde com a fila de respostas e registra as chamadas
function fakeFetch(responses) {
  const calls = [];
  const queue = [...responses];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init });
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (next instanceof Error) throw next;
    if (typeof next === 'function') return next(url, init);
    return next.clone(); // o corpo de um Response só pode ser lido uma vez
  };
  fn.calls = calls;
  return fn;
}

function mockRes() {
  const res = { statusCode: 0, headers: {}, body: '' };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.end = b => { res.body = b; };
  res.json = () => JSON.parse(res.body);
  return res;
}

const jiraIssue = (n, extra = {}) => ({
  id: String(10000 + n),
  key: `TOTSVC-${n}`,
  fields: {
    summary: `Chamado ${n}`,
    project: { key: 'TOTSVC' },
    status: { name: 'Em andamento', statusCategory: { key: 'indeterminate' } },
    priority: { name: 'High' },
    resolution: null,
    reporter: { displayName: 'Hellen' },
    created: '2026-01-05T23:30:00.000-0300',
    updated: '2026-01-06T08:00:00.000-0300',
    ...extra
  }
});

module.exports = { FULL_ENV, cfgWith, json, fakeFetch, mockRes, jiraIssue };
