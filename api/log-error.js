'use strict';
// POST /api/log-error  -> 204. Recebe erros do navegador (ErrorReporter.js) e os escreve nos logs
// da função (Vercel → Logs). Sem armazenamento, sem e-mail/IP/token: só campos curtos e validados.

const MAX_BODY_BYTES = 4096;

function cut(value, max) {
  return String(value === null || value === undefined ? '' : value).replace(/[\r\n]+/g, ' ').slice(0, max);
}

function sameOrigin(req) {
  const h = req.headers || {};
  if (!h.origin) return true; // navegadores enviam Origin em POST cross-origin; same-origin pode omitir
  try { return new URL(h.origin).host === h.host; } catch (e) { return false; }
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return null; } }
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > MAX_BODY_BYTES) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return null; }
}

async function handler(req, res, deps = {}) {
  const log = deps.log || console.error;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.statusCode = 405; return res.end(); }
  if (!sameOrigin(req)) { res.statusCode = 403; return res.end(); }
  const body = await readBody(req);
  if (!body || typeof body !== 'object' || typeof body.message !== 'string') { res.statusCode = 400; return res.end(); }
  log('[client-error]', JSON.stringify({
    message: cut(body.message, 300),
    source: cut(body.source, 200),
    line: Number(body.line) || 0,
    col: Number(body.col) || 0,
    stack: cut(body.stack, 1500),
    page: cut(body.page, 200)
  }));
  res.statusCode = 204;
  return res.end();
}

module.exports = handler;
