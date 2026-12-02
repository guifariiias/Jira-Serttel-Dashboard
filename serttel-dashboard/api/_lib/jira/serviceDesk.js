'use strict';
// serviceDesk.js — Jira Service Management (/rest/servicedeskapi). Somente leitura.
// ATENÇÃO: o ID da fila (ex.: 74) é diferente do ID do Service Desk; ambos vêm de variáveis separadas.
// Os endpoints de fila podem exigir o cabeçalho X-ExperimentalApi — ele é enviado por precaução
// e deve ser revisado após a validação contra a instância real.

const { JiraIntegrationError } = require('./errors');
const T = require('./transformers');

const NUMERIC_ID_RE = /^\d+$/;
const EXPERIMENTAL = { 'X-ExperimentalApi': 'opt-in' };

function numericId(value, label) {
  const s = String(value == null ? '' : value);
  if (!NUMERIC_ID_RE.test(s)) {
    throw new JiraIntegrationError('bad_request', { publicMessage: `${label} inválido.` });
  }
  return s;
}
function paging(start, limit, cfg) {
  return {
    start: Math.max(Number.parseInt(start, 10) || 0, 0),
    limit: Math.min(Math.max(Number.parseInt(limit, 10) || cfg.jira.pageSize, 1), 100)
  };
}
function pageInfo(data, start, limit) {
  const isLast = data && typeof data.isLastPage === 'boolean' ? data.isLastPage : true;
  return { start, limit, isLast, next: isLast ? null : start + limit };
}

function createServiceDeskService(client, cfg) {
  function resolveDeskId(id) {
    const value = id || cfg.jira.serviceDeskId;
    if (!value) throw new JiraIntegrationError('not_configured', { publicMessage: 'JIRA_SERVICE_DESK_ID não configurado.' });
    return numericId(value, 'Service Desk');
  }

  async function listServiceDesks({ start, limit } = {}) {
    const p = paging(start, limit, cfg);
    const data = await client.request('/rest/servicedeskapi/servicedesk', { query: p });
    return {
      serviceDesks: ((data && data.values) || []).map(d => ({
        id: String(d.id), projectId: String(d.projectId || ''), projectKey: d.projectKey || '', nome: d.projectName || ''
      })),
      page: pageInfo(data, p.start, p.limit)
    };
  }

  async function listQueues({ serviceDeskId, start, limit } = {}) {
    const deskId = resolveDeskId(serviceDeskId);
    const p = paging(start, limit, cfg);
    const data = await client.request(`/rest/servicedeskapi/servicedesk/${deskId}/queue`,
      { query: { ...p, includeCount: true }, headers: EXPERIMENTAL });
    return {
      queues: ((data && data.values) || []).map(q => ({ id: String(q.id), nome: q.name || '', total: q.issueCount ?? null })),
      page: pageInfo(data, p.start, p.limit)
    };
  }

  async function listQueueIssues({ serviceDeskId, queueId, start, limit } = {}) {
    const deskId = resolveDeskId(serviceDeskId);
    const qid = numericId(queueId || cfg.jira.queueId, 'Fila');
    const p = paging(start, limit, cfg);
    const data = await client.request(`/rest/servicedeskapi/servicedesk/${deskId}/queue/${qid}/issue`,
      { query: p, headers: EXPERIMENTAL });
    // Os campos devolvidos dependem das colunas da fila; o transformer tolera campos ausentes.
    return {
      issues: ((data && data.values) || []).map(i => T.toInternalIssue(i, cfg)),
      page: pageInfo(data, p.start, p.limit)
    };
  }

  async function getRequestSla(issueKey) {
    const data = await client.request(`/rest/servicedeskapi/request/${encodeURIComponent(issueKey)}/sla`);
    return T.toInternalSla(data);
  }

  return { listServiceDesks, listQueues, listQueueIssues, getRequestSla };
}

module.exports = { createServiceDeskService };
