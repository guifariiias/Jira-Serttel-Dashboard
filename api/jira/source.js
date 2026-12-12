'use strict';
const { withRoute } = require('../_lib/jira/http');
const { effectiveDataSource, isJiraConfigured } = require('../_lib/jira/config');

module.exports = withRoute(async ({ cfg }) => ({
  source: effectiveDataSource(cfg),
  requested: cfg.dataSource,
  jiraConfigured: isJiraConfigured(cfg)
}));
