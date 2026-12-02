// KanbanDueAlerts.js — avisa ao abrir o quadro quando há tarefas atrasadas ou vencendo hoje/amanhã.
//
// Observação: o monitoramento de SLA do dashboard mede DISTRIBUIÇÃO de urgência (os chamados do Jira
// não têm prazo). Os únicos prazos reais do sistema são os do Kanban (campo "Prazo"), por isso o
// alerta fica aqui. Aparece no máximo uma vez por dia por navegador.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'serttel_due_alert_day';

  function addDays(iso, days) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  // today: 'YYYY-MM-DD' no fuso do usuário.
  function summarizeDue(tasks, today) {
    const tomorrow = addDays(today, 1);
    const out = { overdue: 0, today: 0, tomorrow: 0 };
    tasks.forEach((t) => {
      if (t.isArchived || !/^\d{4}-\d{2}-\d{2}$/.test(t.dueDate || '')) return;
      if (t.dueDate < today) out.overdue += 1;
      else if (t.dueDate === today) out.today += 1;
      else if (t.dueDate === tomorrow) out.tomorrow += 1;
    });
    return out;
  }

  function plural(n, one, many) {
    return `${n} ${n === 1 ? one : many}`;
  }

  function describe(summary) {
    const parts = [];
    if (summary.overdue) parts.push(plural(summary.overdue, 'tarefa atrasada', 'tarefas atrasadas'));
    if (summary.today) parts.push(plural(summary.today, 'vence hoje', 'vencem hoje'));
    if (summary.tomorrow) parts.push(plural(summary.tomorrow, 'vence amanhã', 'vencem amanhã'));
    return parts.join(' · ');
  }

  const api = { summarizeDue, describe, addDays };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    return;
  }

  function localToday() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function run() {
    const today = localToday();
    try {
      if (localStorage.getItem(STORAGE_KEY) === today) return;
    } catch (e) {
      /* storage indisponível: segue e avisa */
    }
    const text = describe(summarizeDue(KanbanStore.getData().tasks, today));
    if (!text) return;
    const toast = document.getElementById('kbToast');
    if (toast) {
      toast.textContent = `Prazos: ${text}`;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 6000);
    }
    try {
      localStorage.setItem(STORAGE_KEY, today);
    } catch (e) {
      /* storage indisponível */
    }
  }

  // O quadro carrega de forma assíncrona: espera as tarefas chegarem (até 20 s) e avisa uma vez.
  document.addEventListener('DOMContentLoaded', () => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      const loaded = typeof KanbanStore !== 'undefined' && KanbanStore.getData().tasks.length > 0;
      if (loaded || tries > 40) {
        clearInterval(timer);
        if (loaded) run();
      }
    }, 500);
  });
})(typeof window !== 'undefined' ? window : globalThis);
