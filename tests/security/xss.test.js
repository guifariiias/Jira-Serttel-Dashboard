'use strict';
// Garante que dados externos (Jira / planilha / banco) nunca viram HTML executável.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const { escapeHtml, safeUrl } = require('../../public/assets/scripts/Escape.js');

const PAYLOAD = '<img src=x onerror=alert(1)>';

test('escapeHtml: escapa & < > " \' e trata null/undefined', () => {
  assert.equal(escapeHtml(`<a href="x" onclick='y'>&`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(42), '42');
});

test('safeUrl: só http(s)', () => {
  assert.equal(safeUrl('https://serttel.com.br/x'), 'https://serttel.com.br/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.com', '', null]) assert.equal(safeUrl(bad), '#', String(bad));
});

test('Table.js: campos do chamado são escapados na linha da tabela', () => {
  const tbody = { innerHTML: '' };
  const els = {
    tableBody: tbody,
    paginationBar: { style: {} },
    paginationInfo: { textContent: '' },
    paginationControls: { innerHTML: '', appendChild() {} },
  };
  const ctx = vm.createContext({
    document: { getElementById: id => els[id] || { style: {}, classList: { add() {}, remove() {} } }, createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, appendChild() {}, setAttribute() {} }), querySelector: () => ({ scrollIntoView() {} }) },
    console, escapeHtml,
  });
  vm.runInContext(`
    var JIRA_BASE_URL = 'https://x.atlassian.net/browse/';
    var config = { criticalPriorities: new Set(['Crítica']) };
    var priorityOrder = [], sortColumn = 'chave', sortDirection = 'asc';
    var pageSize = 10, currentPage = 1;
    var currentRows = [{ chave: 'TOT-1"><script>x</script>', resumo: ${JSON.stringify(PAYLOAD)}, relator: ${JSON.stringify(PAYLOAD)},
      setor: ${JSON.stringify(PAYLOAD)}, prioridade: ${JSON.stringify(PAYLOAD)}, resolucao: ${JSON.stringify(PAYLOAD)},
      criado: '2026-01-01', atualizado: '2026-01-02' }];
  `, ctx);
  vm.runInContext(read('public/assets/scripts/Table.js'), ctx);
  vm.runInContext('renderTablePage()', ctx);
  assert.ok(tbody.innerHTML.includes('<tr>'), 'renderizou a linha');
  assert.ok(!/<img|<script/i.test(tbody.innerHTML), 'sem tags injetadas: ' + tbody.innerHTML);
  assert.ok(tbody.innerHTML.includes('&lt;img'));
});

test('Months.js e ChartManager.js: sem onclick inline com chave do banco e com escape no tooltip', () => {
  const months = read('public/assets/scripts/Months.js');
  assert.ok(!/onclick="toggleMonthSelection\('\$\{k\}'\)"/.test(months));
  assert.ok(!/deleteImportedMonth\('\$\{k\}'\)/.test(months));
  assert.match(months, /data-month-key="\$\{escapeHtml\(k\)\}"/);
  assert.match(read('public/assets/scripts/ChartManager.js'), /escapeHtml\(dp\.dataset\.label\)/);
});

test('index.html carrega Escape.js antes de Table/ChartManager/Months', () => {
  const html = read('public/index.html');
  const pos = n => html.indexOf(`scripts/${n}.js`);
  assert.ok(pos('Escape') > 0);
  for (const n of ['Table', 'ChartManager', 'Months']) assert.ok(pos('Escape') < pos(n), n);
});
