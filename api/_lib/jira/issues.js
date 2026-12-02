'use strict';
// issues.js — consultas de chamados (API REST v3). Somente leitura.
// Usa a busca por JQL "enhanced" (GET /rest/api/3/search/jql), paginada por nextPageToken.
// Os endpoints e formatos abaixo seguem a documentação oficial, mas ainda NÃO foram validados
// contra a instância real (ver docs/JIRA_INTEGRATION.md).

const { JiraIntegrationError } = require('./errors');
const T = require('./transformers');

const LIST_FIELDS = ['summary', 'project', 'status', 'priority', 'resolution', 'assignee', 'reporter',
  'created', 'updated', 'components'];
const DETAIL_FIELDS = [...LIST_FIELDS, 'description', 'attachment', 'labels', 'issuetype'];

const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,19}$/;
const ISSUE_KEY_RE = /^([A-Z][A-Z0-9_]{1,19})-\d{1,9}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function badRequest(message) { return new JiraIntegrationError('bad_request', { publicMessage: message }); }

// Monta o JQL somente com valores validados (nada do usuário é concatenado cru).
function buildJql(cfg, { from, to } = {}) {
  const project = cfg.jira.projectKey;
  if (!PROJECT_KEY_RE.test(project)) throw new JiraIntegrationError('internal');
  const clauses = [`project = "${project}"`];
  if (from) { if (!DATE_RE.test(from)) throw badRequest('Parâmetro "from" deve estar no formato YYYY-MM-DD.'); clauses.push(`created >= "${from}"`); }
  if (to)   { if (!DATE_RE.test(to))   throw badRequest('Parâmetro "to" deve estar no formato YYYY-MM-DD.');   clauses.push(`created <= "${to} 23:59"`); }
  return `${clauses.join(' AND ')} ORDER BY created DESC`;
}

function assertIssueKey(cfg, key) {
  const m = typeof key === 'string' ? key.match(ISSUE_KEY_RE) : null;
  if (!m) throw badRequest('Chave de chamado inválida.');
  if (m[1] !== cfg.jira.projectKey) throw new JiraIntegrationError('not_found'); // só o projeto configurado
  return key;
}

function createIssuesService(client, cfg, serviceDesk) {
  async function listIssues({ from, to, pageToken, pageSize } = {}) {
    const maxResults = Math.min(Math.max(Number.parseInt(pageSize, 10) || cfg.jira.pageSize, 1), 100);
    const data = await client.request('/rest/api/3/search/jql', {
      query: { jql: buildJql(cfg, { from, to }), fields: LIST_FIELDS, maxResults, nextPageToken: pageToken }
    });
    const nextPageToken = (data && data.nextPageToken) || null;
    return {
      issues: ((data && data.issues) || []).map(i => T.toInternalIssue(i, cfg)),
      nextPageToken,
      isLast: data && typeof data.isLast === 'boolean' ? data.isLast : !nextPageToken
    };
  }

  // Percorre todas as páginas (base para a futura sincronização). Limitada por maxPages.
  async function fetchAllIssues({ from, to } = {}) {
    const issues = [];
    let pageToken = null;
    let pages = 0;
    let truncated = false;
    do {
      const page = await listIssues({ from, to, pageToken });
      issues.push(...page.issues);
      pages += 1;
      pageToken = page.isLast ? null : page.nextPageToken;
      if (pageToken && pages >= cfg.jira.maxPages) { truncated = true; break; }
    } while (pageToken);
    return { issues, pages, truncated };
  }

  async function getIssue(key, { include = [] } = {}) {
    assertIssueKey(cfg, key);
    const want = new Set(include);
    const raw = await client.request(`/rest/api/3/issue/${encodeURIComponent(key)}`, { query: { fields: DETAIL_FIELDS } });
    const out = T.toInternalIssue(raw, cfg);
    out.anexos = (((raw && raw.fields) || {}).attachment || []).map(T.toInternalAttachment);
    const warnings = [];

    if (want.has('comments')) {
      const c = await client.request(`/rest/api/3/issue/${encodeURIComponent(key)}/comment`, { query: { maxResults: 100, orderBy: 'created' } });
      out.comentarios = ((c && c.comments) || []).map(T.toInternalComment);
      out.comentariosTotal = (c && c.total) ?? out.comentarios.length;
    }
    if (want.has('transitions')) {
      const t = await client.request(`/rest/api/3/issue/${encodeURIComponent(key)}/transitions`);
      out.transicoes = ((t && t.transitions) || []).map(T.toInternalTransition); // apenas leitura
    }
    if (want.has('sla') && serviceDesk) {
      try { out.sla = await serviceDesk.getRequestSla(key); }
      catch (e) { if (e instanceof JiraIntegrationError) warnings.push('sla_indisponivel'); else throw e; }
    }
    if (warnings.length) out.avisos = warnings;
    return out;
  }

  return { listIssues, fetchAllIssues, getIssue };
}

module.exports = { createIssuesService, buildJql, assertIssueKey, LIST_FIELDS, DETAIL_FIELDS };
