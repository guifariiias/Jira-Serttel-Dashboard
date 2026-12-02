// SavedFilters.js — filtros salvos do dashboard (por navegador e por usuário).
//
// Guarda a combinação de Relator / Setor / Prioridade / Resolução / Busca com um nome e reaplica
// com um clique. Os dados ficam em localStorage (chave por usuário); nada vai para o servidor.
(function (root) {
  'use strict';

  const KEY_PREFIX = 'serttel_saved_filters';
  const FIELDS = ['filterRelator', 'filterSetor', 'filterPrioridade', 'filterResolucao', 'searchText'];
  const MAX_FILTERS = 20;
  const MAX_NAME = 40;

  function cleanName(name) {
    return String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  }

  function parseStored(raw) {
    try {
      const parsed = JSON.parse(raw || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((f) => f && typeof f.name === 'string' && f.values && typeof f.values === 'object')
        .slice(0, MAX_FILTERS)
        .map((f) => ({
          name: cleanName(f.name),
          values: FIELDS.reduce((acc, id) => {
            acc[id] = typeof f.values[id] === 'string' ? f.values[id] : id === 'searchText' ? '' : 'all';
            return acc;
          }, {}),
        }));
    } catch (e) {
      return [];
    }
  }

  // Substitui o filtro de mesmo nome (sem diferenciar maiúsculas) ou acrescenta; respeita o limite.
  function upsertFilter(list, name, values) {
    const clean = cleanName(name);
    if (!clean) return list;
    const rest = list.filter((f) => f.name.toLowerCase() !== clean.toLowerCase());
    return rest.concat([{ name: clean, values }]).slice(-MAX_FILTERS);
  }

  function removeFilter(list, name) {
    return list.filter((f) => f.name !== name);
  }

  const api = { cleanName, parseStored, upsertFilter, removeFilter, FIELDS, MAX_FILTERS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    return;
  }

  // ---------- Página ----------
  const $ = (id) => document.getElementById(id);

  function storageKey() {
    const id = typeof currentAuthUser !== 'undefined' && currentAuthUser ? currentAuthUser.id : 'anon';
    return `${KEY_PREFIX}_${id}`;
  }
  function load() {
    try { return parseStored(localStorage.getItem(storageKey())); } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(storageKey(), JSON.stringify(list)); } catch (e) { /* storage indisponível */ }
  }

  function currentValues() {
    return FIELDS.reduce((acc, id) => { acc[id] = $(id) ? $(id).value : ''; return acc; }, {});
  }

  function apply(values) {
    FIELDS.forEach((id) => {
      const el = $(id);
      if (!el) return;
      const wanted = values[id];
      // Só aplica se a opção ainda existir no mês carregado; senão volta para "todos".
      const has = el.tagName !== 'SELECT' || Array.from(el.options).some((o) => o.value === wanted);
      el.value = has ? wanted : el.tagName === 'SELECT' ? 'all' : '';
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  }

  function renderOptions(select, list) {
    select.textContent = '';
    const first = document.createElement('option');
    first.value = '';
    first.textContent = list.length ? 'Filtros salvos…' : 'Nenhum filtro salvo';
    select.appendChild(first);
    list.forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.name;
      opt.textContent = f.name;
      select.appendChild(opt);
    });
  }

  function mount() {
    const content = $('filtersPanelContent');
    if (!content || $('savedFilters')) return;
    const group = document.createElement('div');
    group.className = 'filter-group saved-filters-group';
    group.innerHTML =
      '<label for="savedFilters"><i class="fas fa-bookmark"></i> Filtros salvos</label>' +
      '<div class="saved-filters-row">' +
      '<select id="savedFilters"></select>' +
      '<button type="button" class="btn-saved-filter" id="savedFilterSave" title="Salvar os filtros atuais"><i class="fas fa-floppy-disk"></i></button>' +
      '<button type="button" class="btn-saved-filter" id="savedFilterDelete" title="Excluir o filtro selecionado"><i class="fas fa-trash"></i></button>' +
      '</div>';
    content.appendChild(group);

    const select = $('savedFilters');
    let list = load();
    renderOptions(select, list);

    select.addEventListener('change', () => {
      const found = list.find((f) => f.name === select.value);
      if (found) apply(found.values);
    });
    $('savedFilterSave').addEventListener('click', () => {
      const name = cleanName(window.prompt('Nome para este filtro:'));
      if (!name) return;
      list = upsertFilter(load(), name, currentValues());
      save(list);
      renderOptions(select, list);
      select.value = name;
    });
    $('savedFilterDelete').addEventListener('click', () => {
      if (!select.value) return;
      list = removeFilter(load(), select.value);
      save(list);
      renderOptions(select, list);
    });
  }

  document.addEventListener('DOMContentLoaded', mount);
})(typeof window !== 'undefined' ? window : globalThis);
