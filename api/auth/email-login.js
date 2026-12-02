'use strict';
// GET  /api/auth/email-login  -> { enabled } (o acesso só com e-mail está disponível para ESTA rede?)
// POST /api/auth/email-login  -> { token_hash, type }  (troca por sessão com supabase.auth.verifyOtp)
const { createService, LoginError, MAX_BODY_BYTES } = require('../_lib/emailLogin/core');

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  Object.entries(headers).forEach(([k, v]) => res.setHeader(k, v));
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return null; } }
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY_BYTES) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return null; }
}

async function handler(req, res, deps = {}) {
  try {
    const service = createService(deps.env || process.env, deps);
    if (req.method === 'GET') return send(res, 200, service.status(req));
    if (req.method !== 'POST') return send(res, 405, { error: { code: 'method_not_allowed', message: 'Método não permitido.' } }, { Allow: 'GET, POST' });
    const body = await readBody(req);
    if (!body) throw new LoginError(400, 'bad_request', 'Requisição inválida.');
    return send(res, 200, await service.login(req, body));
  } catch (err) {
    const known = err instanceof LoginError;
    console.error('[email-login]', known ? err.code : 'internal'); // sem e-mail, IP, token ou chave nos logs
    return send(res, known ? err.status : 500, { error: { code: known ? err.code : 'internal', message: known ? err.publicMessage : 'Erro interno.' } });
  }
}

module.exports = handler;
