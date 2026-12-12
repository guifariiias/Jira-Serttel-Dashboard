'use strict';

const { clientIp, parseAllowList, ipAllowed } = require('./ip');

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const MAX_BODY_BYTES = 2048;
const LIMITS = Object.freeze({
  ipFailures:    { max: 30, windowMin: 10 },
  emailFailures: { max: 5,  windowMin: 15 },
  emailTotal:    { max: 20, windowMin: 15 }
});

class LoginError extends Error {
  constructor(status, code, message) { super(code); this.status = status; this.code = code; this.publicMessage = message; }
}

function readConfig(env = process.env) {
  const supabaseUrl = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  return {
    enabled: String(env.EMAIL_ONLY_LOGIN || '').trim().toLowerCase() === 'true',
    supabaseUrl,
    serviceKey: String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    allowList: parseAllowList(env.LOGIN_ALLOWED_IPS),
    allowedDomains: String(env.EMAIL_LOGIN_ALLOWED_DOMAINS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  };
}

function isConfigured(cfg) {
  return /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(cfg.supabaseUrl) && Boolean(cfg.serviceKey) && cfg.allowList.length > 0;
}

function createService(env = process.env, deps = {}) {
  const cfg = readConfig(env);
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const now = deps.now || (() => Date.now());

  const baseHeaders = () => ({ apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' });

  async function rest(path, init = {}) {
    let res;
    try { res = await fetchImpl(`${cfg.supabaseUrl}${path}`, { ...init, headers: { ...baseHeaders(), ...(init.headers || {}) } }); }
    catch (e) { throw new LoginError(503, 'unavailable', 'Acesso rápido indisponível no momento.'); }
    return res;
  }

  async function count(filter) {
    const res = await rest(`/rest/v1/email_login_audit?select=id&${filter}`, { method: 'GET', headers: { Prefer: 'count=exact', Range: '0-0' } });
    if (!res.ok && res.status !== 206) throw new LoginError(503, 'audit_unavailable', 'Acesso rápido indisponível no momento.');
    const m = /\/(\d+)$/.exec(res.headers.get('content-range') || '');
    return m ? Number(m[1]) : 0;
  }

  async function audit(email, ip, outcome, userId) {
    const res = await rest('/rest/v1/email_login_audit', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ email, ip, outcome, user_id: userId || null })
    });
    if (!res.ok) throw new LoginError(503, 'audit_unavailable', 'Acesso rápido indisponível no momento.');
  }

  const since = min => encodeURIComponent(new Date(now() - min * 60000).toISOString());

  function status(req) {
    return { enabled: cfg.enabled && isConfigured(cfg) && ipAllowed(clientIp(req, env), cfg.allowList) };
  }

  function assertSameOrigin(req) {
    const h = req.headers || {};
    const origin = h.origin;
    if (origin) {
      let host; try { host = new URL(origin).host; } catch (e) { host = ''; }
      if (host !== h.host) throw new LoginError(403, 'forbidden', 'Requisição não permitida.');
    }
    if (!/^application\/json/i.test(String(h['content-type'] || ''))) throw new LoginError(415, 'bad_request', 'Requisição inválida.');
  }

  async function login(req, body) {
    if (!cfg.enabled) throw new LoginError(404, 'disabled', 'Recurso indisponível.');
    if (!isConfigured(cfg)) throw new LoginError(503, 'not_configured', 'Acesso rápido não configurado.');
    const ip = clientIp(req, env);
    if (!ipAllowed(ip, cfg.allowList)) throw new LoginError(403, 'network_not_allowed', 'Acesso rápido disponível apenas na rede da empresa.');
    assertSameOrigin(req);

    const email = String((body && body.email) || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new LoginError(400, 'invalid_email', 'Informe um e-mail válido.');
    if (cfg.allowedDomains.length && !cfg.allowedDomains.includes(email.split('@')[1])) {
      await audit(email, ip, 'domain_blocked');
      throw new LoginError(403, 'not_allowed', 'Não foi possível entrar com este e-mail.');
    }

    const fail = encodeURIComponent('neq.success');
    const [ipFails, emailFails, emailTotal] = await Promise.all([
      count(`ip=eq.${encodeURIComponent(ip)}&outcome=${fail}&created_at=gte.${since(LIMITS.ipFailures.windowMin)}`),
      count(`email=eq.${encodeURIComponent(email)}&outcome=${fail}&created_at=gte.${since(LIMITS.emailFailures.windowMin)}`),
      count(`email=eq.${encodeURIComponent(email)}&created_at=gte.${since(LIMITS.emailTotal.windowMin)}`)
    ]);
    if (ipFails >= LIMITS.ipFailures.max || emailFails >= LIMITS.emailFailures.max || emailTotal >= LIMITS.emailTotal.max) {
      await audit(email, ip, 'rate_limited');
      throw new LoginError(429, 'rate_limited', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    }

    const lookup = await rest('/rest/v1/rpc/email_login_lookup', { method: 'POST', body: JSON.stringify({ p_email: email }) });
    if (!lookup.ok) { await audit(email, ip, 'error'); throw new LoginError(503, 'unavailable', 'Acesso rápido indisponível no momento.'); }
    const userId = await lookup.json().catch(() => null);
    if (!userId || typeof userId !== 'string') {
      await audit(email, ip, 'unknown_user');
      throw new LoginError(403, 'not_allowed', 'Não foi possível entrar com este e-mail.');
    }

    const gen = await rest('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'magiclink', email }) });
    const data = gen.ok ? await gen.json().catch(() => null) : null;
    const props = data && (data.properties || data);
    const tokenHash = props && props.hashed_token;
    if (!tokenHash) { await audit(email, ip, 'error', userId); throw new LoginError(502, 'upstream_error', 'Não foi possível entrar agora. Tente novamente.'); }

    await audit(email, ip, 'success', userId);
    return { token_hash: tokenHash, type: props.verification_type || 'magiclink' };
  }

  return { login, status, config: cfg };
}

module.exports = { createService, readConfig, isConfigured, LoginError, LIMITS, MAX_BODY_BYTES };
