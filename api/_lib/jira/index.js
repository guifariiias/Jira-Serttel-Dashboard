'use strict';
// index.js — monta os serviços do Jira a partir da configuração. Ponto único de composição.

const { createJiraClient } = require('./client');
const { createIssuesService } = require('./issues');
const { createServiceDeskService } = require('./serviceDesk');

function createJiraServices(cfg, deps = {}) {
  const client = createJiraClient(cfg, deps);
  const serviceDesk = createServiceDeskService(client, cfg);
  const issues = createIssuesService(client, cfg, serviceDesk);
  return { client, issues, serviceDesk };
}

module.exports = { createJiraServices };
