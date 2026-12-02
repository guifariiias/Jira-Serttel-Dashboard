'use strict';
// GET /api/jira/source — informa ao frontend qual fonte de dados deve usar.
// Padrão: 'local'. Só retorna 'jira' se TICKET_DATA_SOURCE=jira E as credenciais estiverem configuradas.
const { withRoute } = require('../_lib/jira/http');
const { effectiveDataSource, isJiraConfigured } = require('../_lib/jira/config');

module.exports = withRoute(async ({ cfg }) => ({
  source: effectiveDataSource(cfg),
  requested: cfg.dataSource,
  jiraConfigured: isJiraConfigured(cfg)
}));
