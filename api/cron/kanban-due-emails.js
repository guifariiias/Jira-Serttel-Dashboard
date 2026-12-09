'use strict';

const { createGmailSender, GmailRequestError } = require('../_lib/gmail-reminders');
const { timingSafeEqual } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const BATCH_SIZE = 5;
const RUN_BUDGET_MS = 90_000;
// O Gmail pode ter aceitado a mensagem antes de uma falha de conexão. A
// reserva sem vencimento evita reenviar quando o resultado é incerto.
const DELIVERY_IN_PROGRESS = 'infinity';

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

async function updateDelivery(fetchImpl, env, reminder, expectedLease, body) {
  const filters = new URLSearchParams({
    task_id: `eq.${reminder.task_id}`,
    due_date: `eq.${reminder.due_date}`,
    days_before: `eq.${reminder.days_before}`,
    lease_until: `eq.${expectedLease}`,
    sent_at: 'is.null',
    select: 'task_id'
  });
  const rows = await database(fetchImpl, env, `kanban_due_email_deliveries?${filters}`, {
    method: 'PATCH', body, prefer: 'return=representation'
  });
  if (rows.length !== 1) throw new Error('A reserva do lembrete foi alterada.');
}

function reminderMessage(from, reminder, boardUrl) {
  const { task_id, task_key, due_date, days_before, recipient } = reminder;
  const when = days_before === 1 ? 'vence amanhã' : 'vence hoje';
  const dueDate = due_date.split('-').reverse().join('/');
  return {
    from,
    to: recipient,
    messageId: `<kanban-${task_id}-${due_date}-${days_before}@gmail.com>`,
    subject: `Tarefa ${task_key} ${when}`,
    text: `A tarefa ${task_key} ${when} (${dueDate}).\n\nAbra o Quadro de Tarefas: ${boardUrl}`
  };
}

function gmailRejected(error) {
  return error instanceof GmailRequestError && error.status >= 400 && error.status < 500 && error.status !== 408;
}

async function deliverReminder(fetchImpl, env, sendMail, from, reminder, boardUrl, sleep) {
  await updateDelivery(fetchImpl, env, reminder, reminder.lease_until, { lease_until: DELIVERY_IN_PROGRESS });
  const message = reminderMessage(from, reminder, boardUrl);
  try {
    try {
      await sendMail(message);
    } catch (error) {
      if (!(error instanceof GmailRequestError) || error.status !== 429) throw error;
      await sleep(1_000);
      await sendMail(message);
    }
  } catch (error) {
    if (gmailRejected(error)) {
      await updateDelivery(fetchImpl, env, reminder, DELIVERY_IN_PROGRESS, { lease_until: reminder.lease_until });
    } else {
      console.warn('[kanban-due-emails] O Gmail não confirmou o envio. Envio retido para conferência.');
    }
    throw error;
  }
  await updateDelivery(fetchImpl, env, reminder, DELIVERY_IN_PROGRESS, {
    lease_until: reminder.lease_until,
    sent_at: new Date().toISOString()
  });
}

async function handler(req, res, deps = {}) {
  const env = deps.env || process.env;
  const isPreview = env.VERCEL_ENV === 'preview';
  const isTest = isPreview && req.method === 'POST';
  if (req.method !== 'GET' && !isTest) {
    res.setHeader('Allow', isPreview ? 'GET, POST' : 'GET');
    return respond(res, 405, { error: 'method_not_allowed' });
  }
  if (!authorized(req.headers.authorization, env.CRON_SECRET)) return respond(res, 401, { error: 'unauthorized' });
  if (isPreview && !isTest) return respond(res, 403, { error: 'scheduled_sending_disabled_in_preview' });

  const sender = String(env.KANBAN_GMAIL_USER || '').trim();
  if (!/^[a-z0-9.]+@gmail\.com$/i.test(sender)
      || ![env.KANBAN_GMAIL_CLIENT_ID, env.KANBAN_GMAIL_CLIENT_SECRET, env.KANBAN_GMAIL_REFRESH_TOKEN].every(value => value?.trim())) {
    return respond(res, 503, { error: 'missing_gmail_oauth_configuration' });
  }

  const boardUrl = URL.canParse(env.KANBAN_REMINDER_BOARD_URL) ? new URL(env.KANBAN_REMINDER_BOARD_URL) : null;
  if (!isTest && (!env.SUPABASE_SERVICE_ROLE_KEY || !URL.canParse(env.SUPABASE_URL)
      || boardUrl?.protocol !== 'https:' || boardUrl.username || boardUrl.password)) {
    return respond(res, 503, { error: 'missing_reminder_configuration' });
  }

  const from = { name: 'Serttel', address: sender };
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  let sendMail;
  try {
    sendMail = await createGmailSender(env, fetchImpl);
  } catch {
    return respond(res, 503, { error: 'gmail_oauth_unavailable' });
  }

  if (isTest) {
    try {
      const messageId = await sendMail({
        from, to: sender,
        subject: 'Teste do Quadro de Tarefas da Serttel',
        text: 'Este é um teste de envio dos lembretes do Quadro de Tarefas.'
      });
      return respond(res, 200, { sent: 1, messageId });
    } catch {
      return respond(res, 503, { error: 'gmail_test_failed' });
    }
  }

  const sleep = deps.sleep || delay;
  const deadline = Date.now() + RUN_BUDGET_MS;
  let sent = 0;
  let failed = 0;
  try {
    while (Date.now() < deadline) {
      const reminders = await database(fetchImpl, env, 'rpc/claim_kanban_due_emails', { body: { batch_size: BATCH_SIZE } });
      if (!reminders.length) return respond(res, failed ? 503 : 200, { sent, failed });
      for (const reminder of reminders) {
        if (Date.now() >= deadline) return respond(res, 503, { error: 'reminder_run_incomplete', sent, failed });
        try {
          await deliverReminder(fetchImpl, env, sendMail, from, reminder, boardUrl.href, sleep);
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
  return respond(res, 503, { error: 'reminder_run_incomplete', sent, failed });
}

module.exports = handler;
