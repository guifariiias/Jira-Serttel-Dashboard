(function (root) {
  'use strict';

  const MAX_REPORTS = 5;
  const ENDPOINT = '/api/log-error';

  function buildPayload(info, page) {
    const code = String(info.message || '').match(/\b(TypeError|ReferenceError|RangeError|SyntaxError|URIError|AbortError|Promise rejeitada)\b/);
    const path = String(page || '').split(/[?#]/)[0].split('/').pop().replace(/\.html$/, '');
    const source = String(info.source || '').split(/[?#]/)[0].split('/').pop();
    return {
      message: code?.[1] || 'Error',
      source: /^[a-z][a-z0-9_-]{0,50}\.js$/i.test(source) ? source : '',
      line: Number(info.line) || 0,
      col: Number(info.col) || 0,
      page: ['index','tarefas','login'].includes(path) ? path : 'index',
      correlation: root.crypto?.randomUUID?.()
    };
  }

  const api = { buildPayload, MAX_REPORTS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    return;
  }

  let sent = 0;
  const seen = new Set();

  function report(info) {
    if (sent >= MAX_REPORTS) return;
    const payload = buildPayload(info, location.href);
    const fingerprint = payload.message + '|' + payload.source + '|' + payload.line;
    if (seen.has(fingerprint)) return;
    seen.add(fingerprint);
    sent += 1;
    try {
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    } catch (e) {
    }
  }

  window.addEventListener('error', (e) => {
    report({ message: e.message, source: e.filename, line: e.lineno, col: e.colno, stack: e.error && e.error.stack });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason;
    report({ message: 'Promise rejeitada: ' + (reason && reason.message ? reason.message : reason), stack: reason && reason.stack });
  });
})(typeof window !== 'undefined' ? window : globalThis);
