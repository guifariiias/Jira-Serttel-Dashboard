'use strict';
// GET /api/jira/issues/TOTSVC-1234?include=comments,transitions,sla
const { withRoute } = require('../../_lib/jira/http');

module.exports = withRoute(async ({ query, jira }) => {
  const include = String(query.include || '').split(',').map(s => s.trim()).filter(Boolean);
  return jira().issues.getIssue(query.key, { include });
});
