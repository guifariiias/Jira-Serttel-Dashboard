'use strict';

const { createHash } = require('node:crypto');
const { createGmailSender } = require('../api/_lib/gmail-reminders');

async function sendPrivateNoteTest() {
  if (process.env.VERCEL_ENV !== 'production') throw new Error('wrong_environment');
  const [noteId, ownerId, recipientHash] = process.argv.slice(2);
  if (![noteId, ownerId].every(id => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || ''))
      || !/^[0-9a-f]{64}$/.test(recipientHash || '')) throw new Error('scope_invalid');

  const env = process.env;
  if (env.KANBAN_GMAIL_USER !== 'noreplysicaf728@gmail.com' || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('configuration_missing');
  }
  const url = new URL('/rest/v1/kanban_tasks', env.SUPABASE_URL);
  if (url.origin !== 'https://fwgfwwifvbsiqnsvnesa.supabase.co') throw new Error('wrong_database');
  url.search = new URLSearchParams({
    select: 'task_key,due_date,reminder_email,kanban_columns!inner(owner_id,is_private,is_archived)',
    id: 'eq.' + noteId,
    is_archived: 'eq.false',
    'kanban_columns.owner_id': 'eq.' + ownerId,
    'kanban_columns.is_private': 'eq.true',
    'kanban_columns.is_archived': 'eq.false',
    limit: '2'
  });

  const db = await fetch(url, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY },
    signal: AbortSignal.timeout(8_000)
  });
  if (!db.ok) throw new Error('note_lookup_failed');
  const rows = await db.json();
  if (rows.length !== 1 || !rows[0].reminder_email || !rows[0].due_date) throw new Error('note_not_eligible');
  const note = rows[0];
  const recipient = note.reminder_email.trim();
  if (createHash('sha256').update(recipient.toLowerCase()).digest('hex') !== recipientHash) {
    throw new Error('recipient_changed');
  }

  const send = await createGmailSender(env);
  console.log('KANBAN_PRIVATE_NOTE_TEST_STARTED');
  await send({
    from: { name: 'Serttel', address: env.KANBAN_GMAIL_USER },
    to: recipient,
    subject: '[Teste] Lembrete de prazo do Quadro de Tarefas',
    text: 'Este é um teste para a nota ' + note.task_key + ', com prazo em '
      + note.due_date.split('-').reverse().join('/') + '.\n\nAbra o Quadro de Tarefas: '
      + env.KANBAN_REMINDER_BOARD_URL
  });
  console.log('KANBAN_PRIVATE_NOTE_TEST_ACCEPTED');
}

const safeErrors = new Set([
  'wrong_environment', 'scope_invalid', 'configuration_missing', 'wrong_database',
  'note_lookup_failed', 'note_not_eligible', 'recipient_changed'
]);

sendPrivateNoteTest().catch(error => {
  const reason = safeErrors.has(error.message) ? error.message : 'provider_error';
  console.error('KANBAN_PRIVATE_NOTE_TEST_FAILED', reason, Number.isInteger(error.status) ? error.status : 0);
}).finally(() => {
  // Este build serve apenas para o teste e nunca deve ser publicado.
  process.exitCode = 1;
});
