'use strict';
// http.js — envoltório comum das rotas: método, autenticação, erros centralizados e cabeçalhos seguros.
// Sem CORS de propósito: o frontend e a API ficam na mesma origem (Vercel).

const { getConfig } = require('./config');
const { authenticateRequest } = require('./auth');
const { createJiraServices } = require('./index');
const { JiraIntegrationError, toPublicError } = require('./errors');

function queryOf(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  try { return Object.fromEntries(new URL(req.url, 'http://localhost').searchParams); } catch (e) { return {}; }
}
const first = v => (Array.isArray(v) ? v[0] : v);

function send(res, status, body, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  Object.entries(extraHeaders).forEach(([k, v]) => res.setHeader(k, v));
  res.end(JSON.stringify(body));
}

// handler({ cfg, user, query, jira() }) => objeto serializável
function withRoute(handler, { methods = ['GET'] } = {}) {
  return async function route(req, res, deps = {}) {
    try {
      if (!methods.includes(req.method)) {
        throw new JiraIntegrationError('method_not_allowed');
      }
      const cfg = deps.config || getConfig();
      const user = await authenticateRequest(req, cfg, { fetchImpl: deps.authFetch || deps.fetchImpl });
      const rawQuery = queryOf(req);
      const query = Object.fromEntries(Object.entries(rawQuery).map(([k, v]) => [k, first(v)]));
      let services = null;
      const jira = () => (services = services || createJiraServices(cfg, { fetchImpl: deps.jiraFetch || deps.fetchImpl, sleep: deps.sleep }));
      const result = await handler({ cfg, user, query, jira });
      send(res, 200, result);
    } catch (err) {
      const pub = toPublicError(err);
      // Log mínimo e sem dados sensíveis: apenas o código de erro.
      console.error('[jira-api]', err && err.code ? err.code : 'internal', pub.status);
      send(res, pub.status, pub.body, pub.retryAfter ? { 'Retry-After': String(pub.retryAfter) } : {});
    }
  };
}

module.exports = { withRoute, send };
