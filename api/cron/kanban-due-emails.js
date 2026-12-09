'use strict';

const { timingSafeEqual } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const BATCH_SIZE = 5;
const RUN_BUDGET_MS = 90_000;

function respond(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function authorized(header, secret) {
  if (!secret || typeof header !== 'string') return false;
  const sent = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return sent.length === expected.length && timingSafeEqual(sent, expected);
}

async function database(fetchImpl, env, path, { method = 'POST', body, prefer } = {}) {
  const response = await fetchImpl(new URL(`/rest/v1/${path}`, env.SUPABASE_URL), {
    method,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {})
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) throw new Error('Supabase recusou a operação.');
  return response.json();
}

async function sendReminder(fetchImpl, sleep, env, reminder, boardUrl) {
  const { task_id, task_key, due_date, days_before, recipient } = reminder;
  const when = days_before === 1 ? 'vence amanhã' : 'vence hoje';
  const dueDate = due_date.split('-').reverse().join('/');
  // O assunto e o texto identificam o cartão pela chave e preservam seu conteúdo no quadro.
  const request = {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `kanban-due/${task_id}/${due_date}/${days_before}`
    },
    body: JSON.stringify({
      from: env.KANBAN_REMINDER_FROM,
      to: [recipient],
      subject: `Tarefa ${task_key} ${when}`,
      text: `A tarefa ${task_key} ${when} (${dueDate}).\n\nAbra o Quadro de Tarefas: ${boardUrl}`
    })
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try {
      response = await fetchImpl('https://api.resend.com/emails', { ...request, signal: AbortSignal.timeout(8_000) });
    } catch (error) {
      if (attempt === 1) throw error;
    }
    if (response?.ok) return;
    if (response && response.status !== 429 && response.status < 500) break;
    if (attempt === 0) {
      const retrySeconds = Number(response?.headers.get('retry-after')) || 1;
      await sleep(Math.max(1000, Math.min(retrySeconds * 1000, 4000)));
    }
  }
  throw new Error('Resend recusou o envio.');
}

async function recordDelivery(fetchImpl, env, reminder) {
  const filters = new URLSearchParams({
    task_id: `eq.${reminder.task_id}`,
    due_date: `eq.${reminder.due_date}`,
    days_before: `eq.${reminder.days_before}`,
    lease_until: `eq.${reminder.lease_until}`,
    sent_at: 'is.null',
    select: 'task_id'
  });
  const rows = await database(fetchImpl, env, `kanban_due_email_deliveries?${filters}`, {
    method: 'PATCH',
    body: { sent_at: new Date().toISOString() },
    prefer: 'return=representation'
  });
  if (rows.length !== 1) throw new Error('A reserva do lembrete foi alterada durante o envio.');
}

async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return respond(res, 405, { error: 'method_not_allowed' });
  }
  if (!authorized(req.headers.authorization, env.CRON_SECRET)) return respond(res, 401, { error: 'unauthorized' });

  const boardUrl = URL.canParse(env.KANBAN_REMINDER_BOARD_URL) ? new URL(env.KANBAN_REMINDER_BOARD_URL) : null;
  if (!env.RESEND_API_KEY || !env.KANBAN_REMINDER_FROM || !env.SUPABASE_SERVICE_ROLE_KEY
      || !URL.canParse(env.SUPABASE_URL) || boardUrl?.protocol !== 'https:' || boardUrl.username || boardUrl.password) {
    return respond(res, 503, { error: 'missing_reminder_configuration' });
  }

  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const sleep = deps.sleep || delay;
  const deadline = Date.now() + RUN_BUDGET_MS;
  let sent = 0;
  let failed = 0;
  try {
    while (Date.now() < deadline) {
      const reminders = await database(fetchImpl, env, 'rpc/claim_kanban_due_emails', { body: { batch_size: BATCH_SIZE } });
      if (!reminders.length) return respond(res, failed ? 503 : 200, { sent, failed });
      for (const reminder of reminders) {
        try {
          await sendReminder(fetchImpl, sleep, env, reminder, boardUrl.href);
          await recordDelivery(fetchImpl, env, reminder);
          sent++;
        } catch {
          failed++;
        }
        await sleep(500);
      }
    }
  } catch {
    console.error('[kanban-due-emails] Falha ao consultar lembretes.');
    return respond(res, 503, { error: 'reminder_query_failed', sent, failed });
  }
  console.warn('[kanban-due-emails] Tempo de processamento atingido.');
  return respond(res, 503, { error: 'reminder_run_incomplete', sent, failed });
}

module.exports = handler;
