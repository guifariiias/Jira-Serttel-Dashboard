'use strict';
// GET /api/jira/servicedesk?resource=desks|queues|queue-issues[&serviceDeskId=&queueId=&start=&limit=]
// O ID do Service Desk e o ID da fila são configurados separadamente (JIRA_SERVICE_DESK_ID / JIRA_QUEUE_ID).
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
