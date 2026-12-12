'use strict';

const nodemailer = require('nodemailer');

const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const GMAIL_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const mimeTransport = nodemailer.createTransport({
  streamTransport: true, buffer: true, newline: 'windows',
  disableFileAccess: true, disableUrlAccess: true
});

class GmailRequestError extends Error {
  constructor(status) {
    super('A API do Gmail recusou o envio.');
    this.status = status;
  }
}

class GmailOAuthError extends Error {
  constructor(code) {
    super('Não foi possível autorizar o envio na API do Gmail.');
    this.code = code;
  }
}

async function createGmailSender(env, fetchImpl = globalThis.fetch) {
  const credentials = new URLSearchParams({
    client_id: String(env.KANBAN_GMAIL_CLIENT_ID || '').trim(),
    client_secret: String(env.KANBAN_GMAIL_CLIENT_SECRET || '').trim(),
    refresh_token: String(env.KANBAN_GMAIL_REFRESH_TOKEN || '').trim(),
    grant_type: 'refresh_token'
  });
  const tokenResponse = await fetchImpl(GMAIL_TOKEN_URL, {
    method: 'POST', body: credentials, signal: AbortSignal.timeout(8_000)
  });
  const token = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok) {
    const code = ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(token.error)
      ? token.error : 'token_request_failed';
    throw new GmailOAuthError(code);
  }
  if (!token.access_token || (token.scope && !token.scope.split(/\s+/).includes(GMAIL_SEND_SCOPE))) {
    throw new GmailOAuthError('missing_gmail_send_authorization');
  }

  // O endpoint identifica explicitamente a conta remetente. Um token de outra
  // conta não pode enviar em seu nome sem delegação válida no Gmail.
  const account = encodeURIComponent(env.KANBAN_GMAIL_USER.trim());
  const messagesUrl = `https://gmail.googleapis.com/gmail/v1/users/${account}/messages/send`;
  return async message => {
    const mime = await mimeTransport.sendMail(message);
    const response = await fetchImpl(messagesUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: mime.message.toString('base64url') }),
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new GmailRequestError(response.status);
    const result = await response.json();
    if (!result.id) throw new Error('O Gmail não retornou o identificador da mensagem.');
    return result.id;
  };
}

module.exports = { createGmailSender, GmailOAuthError, GmailRequestError };
