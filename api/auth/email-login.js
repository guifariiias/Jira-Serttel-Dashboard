'use strict';

module.exports = function emailLogin(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  res.statusCode = req.method === 'GET' ? 200 : 410;
  res.end(JSON.stringify(req.method === 'GET' ? { enabled: false } : {
    error: { code: 'disabled', message: 'Entre com sua senha na página de login.' }
  }));
};
