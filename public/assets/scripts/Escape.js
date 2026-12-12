(function (root) {
  'use strict';

  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
  }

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
