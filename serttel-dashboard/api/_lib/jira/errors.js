'use strict';
// errors.js — erros normalizados da integração com o Jira.
// A mensagem pública NUNCA inclui corpo de resposta, cabeçalhos, URLs ou credenciais.

const ERROR_DEFS = {
  unauthorized:            [401, 'Autenticação necessária.'],
  forbidden:               [403, 'Você não tem permissão para acessar este recurso.'],
  bad_request:             [400, 'Parâmetros inválidos.'],
  not_found:               [404, 'Recurso não encontrado.'],
  method_not_allowed:      [405, 'Método não permitido.'],
  write_disabled:          [405, 'Operações de escrita no Jira estão desabilitadas nesta etapa.'],
  rate_limited:            [429, 'Limite de requisições do Jira atingido. Tente novamente em instantes.'],
  not_configured:          [503, 'A integração com o Jira não está configurada.'],
  upstream_unavailable:    [503, 'O Jira está indisponível no momento.'],
  timeout:                 [504, 'O Jira demorou demais para responder.'],
  jira_auth_failed:        [502, 'A integração não conseguiu se autenticar no Jira.'],
  jira_forbidden:          [502, 'A conta de integração não tem permissão para este recurso no Jira.'],
  upstream_error:          [502, 'O Jira retornou um erro inesperado.'],
  upstream_invalid_response: [502, 'O Jira retornou uma resposta inválida.'],
  internal:                [500, 'Erro interno.']
};

class JiraIntegrationError extends Error {
  constructor(code, { publicMessage, retryAfter, cause } = {}) {
    const def = ERROR_DEFS[code] || ERROR_DEFS.internal;
    super(code);
    this.name = 'JiraIntegrationError';
    this.code = ERROR_DEFS[code] ? code : 'internal';
    this.status = def[0];
    this.publicMessage = publicMessage || def[1];
    this.retryAfter = retryAfter || null;
    if (cause) this.cause = cause;
  }
}

// Converte qualquer erro em {status, body, retryAfter} seguro para o cliente.
function toPublicError(err) {
  if (err instanceof JiraIntegrationError) {
    return {
      status: err.status,
      retryAfter: err.retryAfter,
      body: { error: { code: err.code, message: err.publicMessage } }
    };
  }
  return { status: 500, retryAfter: null, body: { error: { code: 'internal', message: ERROR_DEFS.internal[1] } } };
}

module.exports = { JiraIntegrationError, toPublicError, ERROR_DEFS };
