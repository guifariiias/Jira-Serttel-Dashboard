'use strict';
// config.js — lê a configuração a partir de variáveis de ambiente (somente backend).
// Nada aqui é enviado ao navegador. Segredos (JIRA_API_TOKEN etc.) nunca saem de getConfig().
// O padrão é SEMPRE 'local': sem variáveis definidas, o sistema não depende do Jira.

const DATA_SOURCES = Object.freeze(['local', 'jira']);
const DEFAULT_PROJECT_KEY = 'TOTSVC';

const str = v => (typeof v === 'string' ? v.trim() : '');
function int(v, def, min, max) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(n, min), max);
}
function jsonObject(v) {
  if (!str(v)) return null;
  try {
    const o = JSON.parse(v);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch (e) { return null; }
}
function httpsOrigin(v) {
  const raw = str(v);
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.origin : '';
  } catch (e) { return ''; }
}
function idOrNull(v) {
  const s = str(v);
  return /^\d+$/.test(s) ? s : null; // IDs do Jira/JSM são numéricos
}

function getConfig(env = process.env) {
  const requested = str(env.TICKET_DATA_SOURCE).toLowerCase();
  return {
    // valor desconhecido/ausente => 'local' (comportamento atual preservado)
    dataSource: DATA_SOURCES.includes(requested) ? requested : 'local',
    jira: {
      baseUrl: httpsOrigin(env.JIRA_BASE_URL),            // ex.: https://zaeserttel.atlassian.net
      authMode: str(env.JIRA_AUTH_MODE).toLowerCase() || 'basic', // 'basic' (e-mail + API token) | 'oauth' (futuro)
      email: str(env.JIRA_EMAIL),
      apiToken: str(env.JIRA_API_TOKEN),                  // SEGREDO
      projectKey: str(env.JIRA_PROJECT_KEY) || DEFAULT_PROJECT_KEY,
      serviceDeskId: idOrNull(env.JIRA_SERVICE_DESK_ID),  // ID do Service Desk (NÃO é o ID da fila)
      queueId: idOrNull(env.JIRA_QUEUE_ID),               // ID da fila (ex.: 74) — configurado separadamente
      sectorFieldId: str(env.JIRA_SECTOR_FIELD_ID),       // ex.: customfield_10050 (a definir após validar o Jira real)
      priorityMap: jsonObject(env.JIRA_PRIORITY_MAP),     // sobrescreve o mapa padrão de prioridades
      pageSize: int(env.JIRA_PAGE_SIZE, 50, 1, 100),
      maxPages: int(env.JIRA_MAX_PAGES, 20, 1, 200),
      timeoutMs: int(env.JIRA_TIMEOUT_MS, 8000, 1000, 25000),
      maxRetries: int(env.JIRA_MAX_RETRIES, 2, 0, 5)
    },
    supabase: {
      url: str(env.SUPABASE_URL).replace(/\/+$/, ''),
      anonKey: str(env.SUPABASE_ANON_KEY)
    },
    allowedEmailDomains: str(env.JIRA_ALLOWED_EMAIL_DOMAINS)
      .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  };
}

function isJiraConfigured(cfg) {
  const j = cfg.jira;
  return Boolean(j.baseUrl && j.authMode === 'basic' && j.email && j.apiToken);
}

// Fonte efetivamente usada: 'jira' só se solicitada E configurada; caso contrário, 'local'.
function effectiveDataSource(cfg) {
  return cfg.dataSource === 'jira' && isJiraConfigured(cfg) ? 'jira' : 'local';
}

// Resumo seguro (somente booleanos/valores não sensíveis) para health/diagnóstico.
function publicSummary(cfg) {
  return {
    requestedSource: cfg.dataSource,
    effectiveSource: effectiveDataSource(cfg),
    jiraConfigured: isJiraConfigured(cfg),
    authMode: cfg.jira.authMode,
    projectKey: cfg.jira.projectKey,
    serviceDeskIdSet: Boolean(cfg.jira.serviceDeskId),
    queueIdSet: Boolean(cfg.jira.queueId),
    sectorFieldSet: Boolean(cfg.jira.sectorFieldId)
  };
}

module.exports = { getConfig, isJiraConfigured, effectiveDataSource, publicSummary, DATA_SOURCES, DEFAULT_PROJECT_KEY };
