'use strict';
// GET /api/jira/issues?from=YYYY-MM-DD&to=YYYY-MM-DD&pageToken=...&pageSize=50
// Devolve chamados do projeto configurado já no formato interno do dashboard. Somente leitura.
const { withRoute } = require('../_lib/jira/http');

module.exports = withRoute(async ({ query, jira }) =>
  jira().issues.listIssues({ from: query.from, to: query.to, pageToken: query.pageToken, pageSize: query.pageSize }));
