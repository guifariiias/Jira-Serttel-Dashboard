// ErrorReporter.js — envia erros de JavaScript do navegador para /api/log-error (aparecem nos logs
// da Vercel). Sem serviço externo, sem dados pessoais: só mensagem, arquivo, linha e pilha curtas,
// além da página sem query/hash. Limita-se a poucos envios por carregamento de página.
(function (root) {
  'use strict';

  const MAX_REPORTS = 5;
  const ENDPOINT = '/api/log-error';

  function cut(value, max) {
    return String(value === null || value === undefined ? '' : value).slice(0, max);
  }

  // Monta o payload (função pura, testada em Node).
  function buildPayload(info, page) {
    return {
      message: cut(info.message, 300),
      source: cut(info.source, 200),
      line: Number(info.line) || 0,
      col: Number(info.col) || 0,
      stack: cut(info.stack, 1500),
      page: cut(String(page || '').split(/[?#]/)[0], 200),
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
      /* relatório de erro nunca pode gerar outro erro */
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
