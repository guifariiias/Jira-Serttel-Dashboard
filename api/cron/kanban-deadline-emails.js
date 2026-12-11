'use strict';

const { timingSafeEqual } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createGmailSender, GmailOAuthError, GmailRequestError } = require('../_lib/gmail-reminders');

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
      return { status: 'retry', last_error, retryAfter: Math.max(0, retryAfter || 0), pause: [401, 403, 429].includes(status) };
    }
    return { status: 'failed', last_error };
  } catch {
    return { status: 'retry', last_error: 'resend_no_response' };
  }
}

async function sendGmail(sendMail, deliveryId, body) {
  try {
    const provider_message_id = await sendMail({ ...body, messageId: `<kanban-deadline-${deliveryId}@gmail.com>` });
    return { status: 'sent', provider_message_id };
  } catch (error) {
    const status = error instanceof GmailRequestError ? error.status : null;
    const last_error = status ? `gmail_http_${status}` : 'gmail_no_response';
    if ([401, 403, 429].includes(status)) return { status: 'retry', last_error, pause: true };
    if (status >= 400 && status < 500 && status !== 408) return { status: 'failed', last_error };
    // O Gmail não tem chave de idempotência. Uma resposta ambígua fica retida.
    return { status: 'uncertain', last_error };
  }
}

async function recordOutcome(fetchImpl, env, delivery, outcome, now, claimedStatus) {
  const { retryAfter = 0, status, last_error = null, provider_message_id } = outcome;
  const timestamp = new Date(now).toISOString();
  const backoffSeconds = Math.min(3600, 300 * 2 ** Math.min(delivery.attempts - 1, 4));
  const filters = new URLSearchParams({
    id: `eq.${delivery.id}`,
    claim_token: `eq.${delivery.claim_token}`,
    status: `eq.${claimedStatus}`,
    select: 'id'
  });
  const retry = status === 'retry';
  const updated = await database(fetchImpl, env, `kanban_deadline_email_deliveries?${filters}`, {
    updated_at: timestamp,
    status,
    last_error,
    ...(retry ? { available_at: new Date(now + Math.max(backoffSeconds, Math.min(retryAfter, 3600)) * 1000).toISOString() } : { request_body: null }),
    ...(status === 'sent' ? { sent_at: timestamp, provider_message_id } : {})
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
  const provider = env.KANBAN_DEADLINE_PROVIDER || 'resend';
  const useGmail = provider === 'gmail';
  const gmailAccount = env.KANBAN_GMAIL_USER?.trim();
  const validGmail = /^[a-z0-9.]+@gmail\.com$/i.test(gmailAccount || '')
    && [env.KANBAN_GMAIL_CLIENT_ID, env.KANBAN_GMAIL_CLIENT_SECRET, env.KANBAN_GMAIL_REFRESH_TOKEN].every(value => value?.trim());
  const validResend = provider === 'resend' && env.KANBAN_DEADLINE_FROM?.trim() && env.RESEND_API_KEY?.trim();
  if (!boardUrl || !httpsUrl(env.SUPABASE_URL) || !env.SUPABASE_SERVICE_ROLE_KEY
      || !(useGmail ? validGmail : validResend)) {
    return reply(res, 503, { error: 'missing_reminder_configuration' });
  }

  let sendMail = (id, body) => sendEmail(fetchImpl, env.RESEND_API_KEY, id, body);
  const from = useGmail ? `Serttel <${gmailAccount}>` : env.KANBAN_DEADLINE_FROM.trim();
  if (useGmail) {
    try {
      const gmailSender = await createGmailSender(env, fetchImpl);
      sendMail = (id, body) => sendGmail(gmailSender, id, body);
    } catch (error) {
      const reason = error instanceof GmailOAuthError ? error.code : 'token_request_failed';
      return reply(res, 503, { error: 'gmail_oauth_unavailable', reason });
    }
  }

  const counts = { sent: 0, retry: 0, failed: 0, uncertain: 0, skipped: 0 };
  const prepare = useGmail ? 'prepare_kanban_deadline_gmail' : 'prepare_kanban_deadline_email';
  const claimedStatus = useGmail ? 'uncertain' : 'processing';
  const stopAt = now() + RUN_BUDGET_MS;
  let delivery;
  try {
    while (now() < stopAt) {
      [delivery] = await database(fetchImpl, env, 'rpc/claim_kanban_deadline_email', {});
      if (!delivery) break;
      const [prepared] = await database(fetchImpl, env, `rpc/${prepare}`, {
        delivery_id: delivery.id,
        token: delivery.claim_token,
        body: emailFor(delivery, boardUrl, from, now())
      });
      if (!prepared) {
        counts.skipped++;
        continue;
      }
      const outcome = await sendMail(delivery.id, prepared.request_body);
      await recordOutcome(fetchImpl, env, delivery, outcome, now(), claimedStatus);
      counts[outcome.status]++;
      if (outcome.status !== 'sent') {
        console.warn('[kanban-deadline-emails]', { deliveryId: delivery.id, status: outcome.status, error: outcome.last_error });
      }
      if (outcome.pause) break;
      await sleep(550);
    }
  } catch {
    console.error('[kanban-deadline-emails] Falha ao processar o job.', { deliveryId: delivery?.id });
    return reply(res, 503, { error: 'reminder_job_failed', ...counts });
  }
  return reply(res, counts.retry || counts.failed || counts.uncertain ? 503 : 200, counts);
}

module.exports = handler;
