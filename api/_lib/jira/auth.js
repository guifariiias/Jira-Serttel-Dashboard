'use strict';
// auth.js — protege as rotas internas validando o token de sessão do Supabase Auth
// (o mesmo login já usado pelo dashboard). Falha "fechada": sem validação, sem acesso.
// Não há cache e o token nunca é registrado em log.

const { JiraIntegrationError } = require('./errors');

function bearerToken(req) {
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const m = /^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/.exec(String(h).trim());
  return m ? m[1] : null;
}

async function authenticateRequest(req, cfg, deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const token = bearerToken(req);
  if (!token) throw new JiraIntegrationError('unauthorized');

  const { url, anonKey } = cfg.supabase;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !anonKey) {
    throw new JiraIntegrationError('not_configured', { publicMessage: 'Autenticação do backend não configurada.' });
  }

  let res;
  try {
    res = await fetchImpl(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  } catch (e) {
    throw new JiraIntegrationError('upstream_unavailable');
  }
  if (res.status === 401 || res.status === 403) throw new JiraIntegrationError('unauthorized');
  if (!res.ok) throw new JiraIntegrationError('upstream_unavailable');

  let user;
  try { user = await res.json(); } catch (e) { throw new JiraIntegrationError('upstream_unavailable'); }
  if (!user || !user.id) throw new JiraIntegrationError('unauthorized');

  const email = String(user.email || '').toLowerCase();
  if (cfg.allowedEmailDomains.length) {
    const domain = email.split('@')[1] || '';
    if (!cfg.allowedEmailDomains.includes(domain)) throw new JiraIntegrationError('forbidden');
  }
  return { id: user.id, email };
}

module.exports = { authenticateRequest, bearerToken };
