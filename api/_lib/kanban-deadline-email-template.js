'use strict';

const DUE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short'
});

function remainingTime(due, now) {
  const minutes = Math.max(1, Math.ceil((due.getTime() - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} min`;
  return rest ? `${hours} h e ${rest} min` : `${hours} h`;
}

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, character => entities[character]);
}

function emailFor(delivery, boardUrl, from, now) {
  const link = new URL(boardUrl);
  link.hash = `t-${delivery.task_id}`;
  const due = new Date(delivery.due_at);
  const title = delivery.title.replace(/[\r\n\t]+/g, ' ').trim();
  const subject = `Prazo próximo · ${delivery.task_key}`;
  const task = `${delivery.task_key} · ${title}`;
  const deadline = `${DUE_FORMAT.format(due)} (horário de Fortaleza)`;
  const remaining = remainingTime(due, now);
  const linkLabel = 'Abrir tarefa no Kanban';

  return {
    from,
    to: [delivery.recipient],
    subject,
    text: [
      `Tarefa: ${task}`,
      `Prazo: ${deadline}`,
      `Tempo restante no momento do aviso: ${remaining}`,
      '',
      `${linkLabel}: ${link.href}`
    ].join('\n'),
    html: `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#17212b">
  <h1 style="font-size:22px">Prazo próximo</h1>
  <p><strong>Tarefa</strong><br>${escapeHtml(task)}</p>
  <p><strong>Prazo</strong><br>${escapeHtml(deadline)}</p>
  <p><strong>Tempo restante no momento do aviso</strong><br>${escapeHtml(remaining)}</p>
  <p><a href="${escapeHtml(link.href)}" style="display:inline-block;padding:10px 16px;background:#17447a;color:#fff;border-radius:6px;text-decoration:underline">${linkLabel}</a></p>
</body>
</html>`
  };
}

module.exports = { emailFor };
