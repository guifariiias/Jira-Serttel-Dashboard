'use strict';
const { withRoute } = require('../_lib/jira/http');
const { JiraIntegrationError } = require('../_lib/jira/errors');

module.exports = withRoute(async ({ query, jira }) => {
  const sd = jira().serviceDesk;
  const p = { serviceDeskId: query.serviceDeskId, queueId: query.queueId, start: query.start, limit: query.limit };
  switch (query.resource || 'desks') {
    case 'desks': return sd.listServiceDesks(p);
    case 'queues': return sd.listQueues(p);
    case 'queue-issues': return sd.listQueueIssues(p);
    default: throw new JiraIntegrationError('bad_request', { publicMessage: 'Recurso inválido.' });
  }
});
