'use strict';

const nodemailer = require('nodemailer');
const env = process.env;
const mailbox = 'noreplysicaf728@gmail.com';
let phase = 'configuration';

async function verifyActivation() {
  if (env.VERCEL_ENV !== 'production') throw new Error('wrong_environment');
  const password = String(env.KANBAN_GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  if (String(env.KANBAN_GMAIL_USER || '').trim() !== mailbox) throw new Error('gmail_sender_mismatch');
  if (!env.KANBAN_GMAIL_APP_PASSWORD) throw new Error('gmail_password_missing');
  if (!/^[a-z0-9]{16}$/i.test(password)) throw new Error('gmail_password_format_invalid');
  if (!env.CRON_SECRET) throw new Error('cron_secret_missing');
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('supabase_key_missing');
  if (env.KANBAN_REMINDER_BOARD_URL?.trim() !== 'https://serttel-jira.vercel.app/tarefas') throw new Error('wrong_board_url');

  phase = 'database';
  const endpoint = new URL('/rest/v1/kanban_due_email_deliveries?select=task_id&limit=0', env.SUPABASE_URL);
  if (endpoint.origin !== 'https://fwgfwwifvbsiqnsvnesa.supabase.co') throw new Error('wrong_database');
  const database = await fetch(endpoint, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY },
    signal: AbortSignal.timeout(8_000)
  });
  if (!database.ok) throw Object.assign(new Error('database_unavailable'), { responseCode: database.status });

  phase = 'smtp';
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: mailbox, pass: password },
    dnsTimeout: 8_000, connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 10_000,
    disableFileAccess: true, disableUrlAccess: true
  });
  try {
    console.log('KANBAN_GMAIL_SMTP_TEST_STARTED');
    const result = await transport.sendMail({
      from: { name: 'Serttel', address: mailbox }, to: mailbox,
      subject: 'Teste do Quadro de Tarefas da Serttel',
      text: 'O Gmail aceitou o teste de envio do Quadro de Tarefas da Serttel.'
    });
    if (!result.accepted.includes(mailbox)) throw new Error('recipient_not_accepted');
    console.log('KANBAN_GMAIL_SMTP_TEST_OK');
  } finally {
    transport.close();
  }
}

verifyActivation().catch(error => {
  const reason = phase === 'configuration' && /^[a-z_]+$/.test(error.message) ? error.message
    : (/^[A-Z][A-Z0-9_]{1,25}$/.test(error.code || '') ? error.code : 'unknown');
  console.error('KANBAN_GMAIL_PREFLIGHT_FAILED', phase, reason, Number.isInteger(error.responseCode) ? error.responseCode : 0);
  process.exitCode = 1;
});
