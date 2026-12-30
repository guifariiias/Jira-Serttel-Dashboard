'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../../public/assets/scripts/TicketEdit.js');
const ROOT = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const base = { resumo: 'Impressora parada', setor: 'TIC', relator: 'Luiz', prioridade: 'Alta', resolucao: 'Corrigido', criado: '2026-10-02', atualizado: '2026-10-03' };
const known = { setor: ['CTB', 'TIC'], relator: ['Luiz'], resolucao: ['Corrigido'] };

test('validateTicket: aceita dados válidos e padroniza a grafia de setor existente (ctb -> CTB)', () => {
  const r = T.validateTicket({ ...base, setor: '  ctb ' }, known);
  assert.equal(r.ok, true);
  assert.equal(r.values.setor, 'CTB');
});

test('validateTicket: setor vazio ou "Não informado" fica vazio (mesmo formato dos dados importados)', () => {
  assert.equal(T.validateTicket({ ...base, setor: '' }, known).values.setor, '');
  assert.equal(T.validateTicket({ ...base, setor: 'não informado' }, known).values.setor, '');
  assert.equal(T.validateTicket({ ...base, setor: '' }, known).ok, true);
});

test('validateTicket: campos obrigatórios e datas', () => {
  const r = T.validateTicket({ ...base, resumo: ' ', relator: '', prioridade: '', resolucao: '', criado: '2026-02-31', atualizado: 'x' }, known);
  assert.equal(r.ok, false);
  for (const f of ['resumo', 'relator', 'prioridade', 'resolucao', 'criado', 'atualizado']) assert.ok(r.errors[f], f);
  assert.ok(T.validateTicket({ ...base, atualizado: '2026-10-01' }, known).errors.atualizado); // anterior à criação
  assert.ok(T.validateTicket({ ...base, resumo: 'x'.repeat(501) }, known).errors.resumo);
});

const entry = () => ({
  mes: 'Outubro', ano: '2026', activeSectors: ['TIC', 'CPD'], resolvedTypes: ['Corrigido'], criticalPriorities: [],
  issues: [{ chave: 'TOTSVC-1', ...base }, { chave: 'TOTSVC-2', ...base, setor: 'CPD' }]
});

test('applyToEntry: TIC -> CTB altera só o chamado, não muta o original e ativa o setor novo', () => {
  const e = entry();
  const out = T.applyToEntry(e, 'TOTSVC-1', { ...base, setor: 'CTB', prioridade: 'Crítica' });
  assert.equal(out.issues[0].setor, 'CTB');
  assert.equal(out.issues[1].setor, 'CPD');
  assert.equal(e.issues[0].setor, 'TIC');                       // original intacto
  assert.ok(out.activeSectors.includes('CTB'));                 // não volta desativado ao reabrir o mês
  assert.deepEqual(out.criticalPriorities, ['Crítica']);
  assert.equal(out.issues[0].chave, 'TOTSVC-1');                // chave nunca muda
});

test('applyToEntry: lista de setores ativos vazia (= todos) continua vazia; chamado ausente => null', () => {
  const e = entry(); e.activeSectors = [];
  assert.deepEqual(T.applyToEntry(e, 'TOTSVC-1', { ...base, setor: 'CTB' }).activeSectors, []);
  assert.equal(T.applyToEntry(entry(), 'NAO-EXISTE', base), null);
});

test('patchSavedMonths: atualiza todos os meses que contêm o chamado e ignora os demais', () => {
  const saved = { Outubro_2026: entry(), Setembro_2026: { mes: 'Setembro', ano: '2026', issues: [{ chave: 'X-9', ...base }] } };
  const up = T.patchSavedMonths(saved, 'TOTSVC-1', { ...base, setor: 'CTB' });
  assert.deepEqual(Object.keys(up), ['Outubro_2026']);
  assert.deepEqual(T.patchSavedMonths(saved, 'NADA', base), {});
});

test('integração estática: tabela, modal e script ligados no index.html', () => {
  const html = read('public/index.html'), table = read('public/assets/scripts/Table.js');
  assert.match(table, /class="btn-row-edit"/);
  assert.match(html, /id="editTicketModal"/);
  assert.match(html, /<script src="assets\/scripts\/TicketEdit\.js"><\/script>/);
  assert.ok(html.indexOf('Table.js') < html.indexOf('TicketEdit.js'));
  for (const id of ['editTicketForm', 'editSaveBtn', 'editChave', 'editFormMsg', 'edit_resumo', 'edit_setor', 'edit_relator', 'edit_prioridade', 'edit_resolucao', 'edit_criado', 'edit_atualizado'])
    assert.ok(html.includes(`id="${id}"`), id);
  // seletores uniformes: combobox próprio (sem <datalist>/<select> nativos) e datas com o mesmo wrapper
  const modal = html.slice(html.indexOf('id="editTicketModal"'), html.indexOf('id="deleteMonthConfirmModal"'));
  assert.ok(!/<datalist|<select/.test(modal));
  for (const f of ['setor', 'relator', 'prioridade', 'resolucao']) {
    assert.match(modal, new RegExp(`data-combo="${f}"`));
    assert.match(modal, new RegExp(`role="combobox"[^>]*aria-controls="editList_${f}"|aria-controls="editList_${f}"[^>]*role="combobox"`));
    assert.ok(modal.includes(`id="editList_${f}"`), f);
  }
  assert.match(modal, /combo-strict[^>]*data-combo="prioridade"|data-combo="prioridade"/);
  assert.equal((modal.match(/class="date-wrap"/g) || []).length, 2);
  // todo $('...') do módulo precisa existir no HTML (exceto o toast, criado dinamicamente)
  const ids = [...read('public/assets/scripts/TicketEdit.js').matchAll(/\$\('([A-Za-z_]+)'\)/g)].map(m => m[1]).filter(i => !['appToast', 'badgeTotal'].includes(i)); // toast é criado em runtime; badgeTotal é opcional (código protege)
  const ok = i => html.includes(`id="${i}"`) || /^editErr_|^edit_/.test(i);
  assert.deepEqual([...new Set(ids)].filter(i => !ok(i)), []);
});
