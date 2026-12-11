'use strict';

const { timingSafeEqual } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const RUN_BUDGET_MS = 40_000;
const REQUEST_TIMEOUT_MS = 7_000;
const DUE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short'
});

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function authorized(header, secret) {
  if (!secret || typeof header !== 'string') return false;
  const provided = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function httpsUrl(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password ? url : null;
}

function database(fetchImpl, env, path, body, method = 'POST') {
  const url = new URL(`/rest/v1/${path}`, env.SUPABASE_URL);
  return fetchImpl(url, {
    method,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(method === 'PATCH' ? { Prefer: 'return=representation' } : {})
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  }).then(response => {
    if (!response.ok) throw new Error('database_request_failed');
    return response.json();
  });
}

function remainingTime(due, now) {
  const minutes = Math.max(1, Math.ceil((due.getTime() - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} min`;
  return rest ? `${hours} h e ${rest} min` : `${hours} h`;
}

function emailFor(delivery, boardUrl, from, now) {
  const link = new URL(boardUrl);
  link.hash = `t-${delivery.task_id}`;
  const due = new Date(delivery.due_at);
  const title = delivery.title.replace(/[\r\n\t]+/g, ' ').trim();
  return {
    from,
    to: [delivery.recipient],
    subject: `Prazo próximo · ${delivery.task_key}`,
    text: [
      `Tarefa: ${delivery.task_key} · ${title}`,
      `Prazo: ${DUE_FORMAT.format(due)} (horário de Fortaleza)`,
      `Tempo restante no momento do aviso: ${remainingTime(due, now)}`,
      '',
      `Abrir tarefa: ${link.href}`
    ].join('\n')
  };
}

async function sendEmail(fetchImpl, apiKey, deliveryId, body) {
  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `kanban-deadline/${deliveryId}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok && typeof result.id === 'string' && result.id) {
      return { status: 'sent', provider_message_id: result.id };
    }

    const { status } = response;
    const last_error = `resend_http_${status}`;
    if (status === 409 && result.name !== 'concurrent_idempotent_requests') {
      return { status: 'uncertain', last_error };
    }
    if (response.ok || status >= 500 || [401, 403, 408, 409, 429].includes(status)) {
      const retryAfter = Number(response.headers.get('retry-after'));
      return { status: 'retry', last_error, retryAfter: Math.max(0, retryAfter || 0) };
    }
    return { status: 'failed', last_error };
  } catch {
    return { status: 'retry', last_error: 'resend_no_response' };
  }
}

async function recordOutcome(fetchImpl, env, delivery, outcome, now) {
  const { retryAfter = 0, ...fields } = outcome;
  const timestamp = new Date(now).toISOString();
  const backoffSeconds = Math.min(3600, 300 * 2 ** Math.min(delivery.attempts - 1, 4));
  const filters = new URLSearchParams({
    id: `eq.${delivery.id}`,
    claim_token: `eq.${delivery.claim_token}`,
    status: 'eq.processing',
    select: 'id'
  });
  const retry = outcome.status === 'retry';
  const updated = await database(fetchImpl, env, `kanban_deadline_email_deliveries?${filters}`, {
    updated_at: timestamp,
    last_error: null,
    ...fields,
    ...(retry ? { available_at: new Date(now + Math.max(backoffSeconds, Math.min(retryAfter, 3600)) * 1000).toISOString() } : { request_body: null }),
    ...(outcome.status === 'sent' ? { sent_at: timestamp } : {})
  }, 'PATCH');
  if (updated.length !== 1) throw new Error('claim_lost');
}

async function handler(req, res, dependencies = {}) {
  const { env = process.env, fetchImpl = globalThis.fetch, now = Date.now, sleep = delay } = dependencies;
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(res, 405, { error: 'method_not_allowed' });
  }
  if (!authorized(req.headers.authorization, env.KANBAN_DEADLINE_CRON_SECRET)) {
    return reply(res, 401, { error: 'unauthorized' });
  }

  const boardUrl = httpsUrl(env.KANBAN_DEADLINE_BOARD_URL);
  if (!boardUrl || !httpsUrl(env.SUPABASE_URL) || !env.SUPABASE_SERVICE_ROLE_KEY
      || !env.KANBAN_DEADLINE_FROM?.trim() || !env.RESEND_API_KEY?.trim()) {
    return reply(res, 503, { error: 'missing_reminder_configuration' });
  }

  const counts = { sent: 0, retry: 0, failed: 0, uncertain: 0, skipped: 0 };
  const stopAt = now() + RUN_BUDGET_MS;
  let delivery;
  try {
    while (now() < stopAt) {
      [delivery] = await database(fetchImpl, env, 'rpc/claim_kanban_deadline_email', {});
      if (!delivery) break;
      const [prepared] = await database(fetchImpl, env, 'rpc/prepare_kanban_deadline_email', {
        delivery_id: delivery.id,
        token: delivery.claim_token,
        body: emailFor(delivery, boardUrl, env.KANBAN_DEADLINE_FROM.trim(), now())
      });
      if (!prepared) {
        counts.skipped++;
        continue;
      }
      const outcome = await sendEmail(fetchImpl, env.RESEND_API_KEY, delivery.id, prepared.request_body);
      await recordOutcome(fetchImpl, env, delivery, outcome, now());
      counts[outcome.status]++;
      if (outcome.status !== 'sent') {
        console.warn('[kanban-deadline-emails]', { deliveryId: delivery.id, status: outcome.status, error: outcome.last_error });
      }
      if (['resend_http_429', 'resend_http_401', 'resend_http_403'].includes(outcome.last_error)) break;
      await sleep(550);
    }
  } catch {
    console.error('[kanban-deadline-emails] Falha ao processar o job.', { deliveryId: delivery?.id });
    return reply(res, 503, { error: 'reminder_job_failed', ...counts });
  }
  return reply(res, counts.retry || counts.failed || counts.uncertain ? 503 : 200, counts);
}

module.exports = handler;
