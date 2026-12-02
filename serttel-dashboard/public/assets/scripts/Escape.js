// Escape.js — escape de HTML para qualquer texto de origem externa (Jira, planilhas XLSX, banco)
// que seja montado em string e atribuído a innerHTML. Prefira textContent quando possível;
// use escapeHtml() quando for preciso montar marcação. Também serve para valores de atributo.
//
// Carregar ANTES de Table.js, ChartManager.js e Months.js.
(function (root) {
  'use strict';

  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
  }

  // Aceita só http(s) em links vindos de dados; qualquer outra coisa (javascript:, data:) vira "#".
  function safeUrl(value) {
    const url = String(value === null || value === undefined ? '' : value).trim();
    return /^https?:\/\//i.test(url) ? url : '#';
  }

  const api = { escapeHtml, safeUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.escapeHtml = escapeHtml;
    root.safeUrl = safeUrl;
  }
})(typeof window !== 'undefined' ? window : globalThis);
