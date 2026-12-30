'use strict';

const MAX_BODY_BYTES = 4096;

const { randomUUID } = require('node:crypto');
let minute = 0;
let requests = 0;

function sameOrigin(req) {
  const h = req.headers || {};
  if (!h.origin) return false;
  try { const url=new URL(h.origin); return url.host===h.host && (url.protocol==='https:' || url.hostname==='localhost'); } catch (e) { return false; }
}

async function readBody(req) {
  if (req.body != null) {
    try {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') :
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      return Buffer.byteLength(raw) <= MAX_BODY_BYTES ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  if (!req[Symbol.asyncIterator]) return null;
  let size = 0; const chunks = [];
  for await (const c of req) { size += Buffer.byteLength(c); if (size > MAX_BODY_BYTES) return null; chunks.push(Buffer.from(c)); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return null; }
}

async function handler(req, res, deps = {}) {
  const log = deps.log || console.error;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.statusCode = 405; return res.end(); }
  if (!sameOrigin(req)) { res.statusCode = 403; return res.end(); }
  const now=Math.floor(Date.now()/60000);
  if(now!==minute){ minute=now; requests=0; }
  if(++requests>120){ res.statusCode=429; return res.end(); }
  const body = await readBody(req).catch(()=>null);
  if (!body || typeof body !== 'object' || typeof body.message !== 'string') { res.statusCode = 400; return res.end(); }
  log('[client-error]', JSON.stringify({
    message: ['TypeError','ReferenceError','RangeError','SyntaxError','URIError','AbortError','Promise rejeitada'].includes(body.message) ? body.message : 'Error',
    source: typeof body.source==='string' && /^[a-z][a-z0-9_-]{0,50}\.js$/i.test(body.source) ? body.source : '',
    line: Number(body.line) || 0,
    col: Number(body.col) || 0,
    correlation: typeof body.correlation==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.correlation) ? body.correlation : randomUUID(),
    page: ['index','tarefas','login'].includes(body.page)?body.page:'unknown'
  }));
  res.statusCode = 204;
  return res.end();
}

module.exports = handler;
