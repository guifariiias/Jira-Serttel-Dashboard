// KanbanExport.js — exporta o quadro de tarefas para CSV (abre direto no Excel em pt-BR).
//
// - Separador ";" e BOM UTF-8 (o Excel brasileiro espera os dois).
// - Proteção contra "CSV injection": células que começam com = + - @ ganham um apóstrofo.
// - Exporta todas as tarefas ativas que o usuário pode ver (a RLS do banco já filtra colunas privadas).
(function (root) {
  'use strict';

  const HEADERS = ['Chave', 'Resumo', 'Status', 'Prioridade', 'Setor', 'Responsável', 'Prazo', 'Tags'];

  function formatDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }

  function csvCell(value) {
    let text = String(value === null || value === undefined ? '' : value).replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[";]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  // tasks: objetos do KanbanStore; lookup: { columnTitle(id), tagName(id) }.
  function buildCsv(tasks, lookup) {
    const rows = tasks.map((t) =>
      [
        t.key,
        t.summary,
        lookup.columnTitle(t.columnId),
        t.priority,
        t.sector,
        t.assignees?.join(', ') ?? t.assignee,
        formatDate(t.dueDate),
        (t.tagIds || []).map(lookup.tagName).filter(Boolean).join(', '),
      ]
        .map(csvCell)
        .join(';')
    );
    return '\uFEFF' + [HEADERS.join(';')].concat(rows).join('\r\n') + '\r\n';
  }

  const api = { buildCsv, csvCell, formatDate, HEADERS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    return;
  }

  function download(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportBoard() {
    if (typeof KanbanStore === 'undefined') return;
    const data = KanbanStore.getData();
    const tasks = data.tasks.filter((t) => !t.isArchived);
    const csv = buildCsv(tasks, {
      columnTitle: (id) => (KanbanStore.findColumn(id) || {}).title || '',
      tagName: (id) => (KanbanStore.findTag(id) || {}).name || '',
    });
    download(`quadro-tarefas-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('kbExportBtn');
    if (button) button.addEventListener('click', exportBoard);
  });
})(typeof window !== 'undefined' ? window : globalThis);
