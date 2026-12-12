'use strict';
const { withRoute } = require('../../_lib/jira/http');

module.exports = withRoute(async ({ query, jira }) => {
  const include = String(query.include || '').split(',').map(s => s.trim()).filter(Boolean);
  return jira().issues.getIssue(query.key, { include });
});
