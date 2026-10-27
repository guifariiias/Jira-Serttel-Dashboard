'use strict';
// client.js — cliente HTTP centralizado e SOMENTE LEITURA para o Jira Cloud.
// Responsabilidades: autenticação, timeout, retentativas (429/502/503/504/rede) e erros normalizados.
// Nesta etapa qualquer método diferente de GET é recusado (write_disabled).

const { JiraIntegrationError } = require('./errors');
const { isJiraConfigured } = require('./config');

const RETRYABLE_STATUS = new Set([502, 503, 504]);
const MAX_RETRY_AFTER_MS = 5000; // em função serverless não vale esperar mais que isso
const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const backoff = attempt => 300 * Math.pow(2, attempt);

function createJiraClient(cfg, deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const sleep = deps.sleep || defaultSleep;
  const { baseUrl, authMode, email, apiToken, timeoutMs, maxRetries } = cfg.jira;

  function authHeader() {
    if (authMode === 'basic') {
      return 'Basic ' + Buffer.from(`${email}:${apiToken}`).toString('base64');
    }
    // OAuth 2.0 (3LO) é uma extensão futura: exige cloudId e gerenciamento de refresh token.
    throw new JiraIntegrationError('not_configured');
  }

  function buildUrl(path, query) {
    if (typeof path !== 'string' || !path.startsWith('/rest/')) throw new JiraIntegrationError('internal');
    const url = new URL(baseUrl + path);
    Object.entries(query || {}).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '') return;
      url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
    });
    return url;
  }

  async function fetchOnce(url, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  function retryAfterMs(res, attempt) {
    const header = res.headers && res.headers.get ? res.headers.get('retry-after') : null;
    const secs = Number.parseFloat(header);
    return Number.isFinite(secs) && secs >= 0 ? Math.round(secs * 1000) : backoff(attempt);
  }

  function mapStatus(status) {
    if (status === 401) return new JiraIntegrationError('jira_auth_failed');
    if (status === 403) return new JiraIntegrationError('jira_forbidden');
    if (status === 404) return new JiraIntegrationError('not_found');
    if (status >= 500) return new JiraIntegrationError('upstream_unavailable');
    return new JiraIntegrationError('upstream_error');
  }

  async function request(path, { method = 'GET', query, headers } = {}) {
    if (method !== 'GET') throw new JiraIntegrationError('write_disabled');
    if (!isJiraConfigured(cfg)) throw new JiraIntegrationError('not_configured');

    const url = buildUrl(path, query);
    const init = {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: authHeader(), ...(headers || {}) }
    };

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let res;
      try {
        res = await fetchOnce(url, init);
      } catch (err) {
        const code = err && (err.name === 'AbortError' || err.name === 'TimeoutError') ? 'timeout' : 'upstream_unavailable';
        if (attempt < maxRetries) { await sleep(backoff(attempt)); continue; }
        throw new JiraIntegrationError(code);
      }

      if (res.ok) {
        try { return await res.json(); }
        catch (e) { throw new JiraIntegrationError('upstream_invalid_response'); }
      }
      if (res.status === 429) {
        const wait = retryAfterMs(res, attempt);
        if (attempt < maxRetries && wait <= MAX_RETRY_AFTER_MS) { await sleep(wait); continue; }
        throw new JiraIntegrationError('rate_limited', { retryAfter: Math.max(1, Math.ceil(wait / 1000)) });
      }
      if (RETRYABLE_STATUS.has(res.status) && attempt < maxRetries) { await sleep(backoff(attempt)); continue; }
      throw mapStatus(res.status);
    }
    throw new JiraIntegrationError('upstream_unavailable'); // inalcançável; segurança
  }

  return { request };
}

module.exports = { createJiraClient };
