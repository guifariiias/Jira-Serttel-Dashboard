'use strict';
const { withRoute } = require('../_lib/jira/http');

module.exports = withRoute(async ({ query, jira }) =>
  jira().issues.listIssues({ from: query.from, to: query.to, pageToken: query.pageToken, pageSize: query.pageSize }));
