'use strict';
// GET /api/jira/health[?probe=1] — diagnóstico seguro (sem segredos).
// Com probe=1 faz UMA leitura (/rest/api/3/myself) para validar as credenciais, sem alterar nada.
const { withRoute } = require('../_lib/jira/http');
const { publicSummary, isJiraConfigured } = require('../_lib/jira/config');
const { JiraIntegrationError } = require('../_lib/jira/errors');

module.exports = withRoute(async ({ cfg, query, jira }) => {
  const out = { ...publicSummary(cfg) };
  if (query.probe === '1' && isJiraConfigured(cfg)) {
    try {
      await jira().client.request('/rest/api/3/myself');
      out.probe = { ok: true };
    } catch (e) {
      if (!(e instanceof JiraIntegrationError)) throw e;
      out.probe = { ok: false, code: e.code };
    }
  }
  return out;
});
