
(function () {
    'use strict';

    const NOT_INFORMED = 'Não informado';
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    const LIMITS = { resumo: 500, setor: 40, relator: 120, resolucao: 60 };
    const CRITICAL_RE = /cr[ií]tica|gravíssima/i;
    const FIELDS = ['resumo', 'setor', 'relator', 'prioridade', 'resolucao', 'criado', 'atualizado'];

    function clean(value) { return String(value == null ? '' : value).replace(/\s+/g, ' ').trim(); }

    function canonicalCase(value, existing) {
        const v = clean(value);
        if (!v) return v;
        const found = (existing || []).find(e => clean(e).toLowerCase() === v.toLowerCase());
        return found !== undefined ? clean(found) : v;
    }

    function isRealDate(s) {
        if (!DATE_RE.test(s)) return false;
        const d = new Date(s + 'T00:00:00Z');
        return !isNaN(d) && d.toISOString().slice(0, 10) === s;
    }

    function validateTicket(raw, known) {
        known = known || {};
        const errors = {};
        const v = {
            resumo: clean(raw.resumo),
            setor: canonicalCase(raw.setor, known.setor),
            relator: canonicalCase(raw.relator, known.relator),
            prioridade: clean(raw.prioridade),
            resolucao: canonicalCase(raw.resolucao, known.resolucao),
            criado: clean(raw.criado),
            atualizado: clean(raw.atualizado)
        };
        if (v.setor.toLowerCase() === NOT_INFORMED.toLowerCase()) v.setor = '';
        if (!v.resumo) errors.resumo = 'Informe o resumo.';
        if (!v.relator) errors.relator = 'Informe o relator.';
        if (!v.prioridade) errors.prioridade = 'Escolha a prioridade.';
        if (!v.resolucao) errors.resolucao = 'Informe a resolução.';
        ['resumo', 'setor', 'relator', 'resolucao'].forEach(f => {
            if (!errors[f] && v[f].length > LIMITS[f]) errors[f] = `Máximo de ${LIMITS[f]} caracteres.`;
        });
        if (!isRealDate(v.criado)) errors.criado = 'Data inválida.';
        if (!isRealDate(v.atualizado)) errors.atualizado = 'Data inválida.';
        if (!errors.criado && !errors.atualizado && v.atualizado < v.criado) errors.atualizado = 'Não pode ser anterior à data de criação.';
        return { ok: Object.keys(errors).length === 0, errors, values: v };
    }

    function sameValues(issue, values) { return FIELDS.every(f => clean(issue[f]) === values[f]); }

    function applyToEntry(entry, chave, values, now) {
        if (!entry || !Array.isArray(entry.issues)) return null;
        const idx = entry.issues.findIndex(i => i.chave === chave);
        if (idx === -1) return null;
        const issues = entry.issues.slice();
        issues[idx] = Object.assign({}, issues[idx], values);
        const out = Object.assign({}, entry, { issues, savedAt: now || new Date().toLocaleString('pt-BR') });
        const label = values.setor || NOT_INFORMED;
        if (Array.isArray(entry.activeSectors) && entry.activeSectors.length && !entry.activeSectors.includes(label)) {
            out.activeSectors = entry.activeSectors.concat(label);
        }
        const res = new Set(entry.resolvedTypes || []); if (values.resolucao) res.add(values.resolucao);
        out.resolvedTypes = [...res];
        const crit = new Set(entry.criticalPriorities || []); if (CRITICAL_RE.test(values.prioridade)) crit.add(values.prioridade);
        out.criticalPriorities = [...crit];
        return out;
    }

    function patchSavedMonths(saved, chave, values, now) {
        const updates = {};
        Object.keys(saved || {}).forEach(k => {
            const next = applyToEntry(saved[k], chave, values, now);
            if (next) updates[k] = next;
        });
        return updates;
    }

    const api = { validateTicket, applyToEntry, patchSavedMonths, canonicalCase, sameValues, clean, isRealDate, NOT_INFORMED };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    const $ = id => document.getElementById(id);
    let editingChave = null;
    let editingMonths;
    let saving = false;

    function uniqueSorted(list) {
        return [...new Set(list.map(clean).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }

    function collectKnown() {
        const pools = [allIssues];
        const saved = getSavedMonths();
        Object.keys(saved).forEach(k => { if (saved[k] && Array.isArray(saved[k].issues)) pools.push(saved[k].issues); });
        const all = [].concat(...pools);
        return {
            setor: uniqueSorted(all.map(i => i.setor)),
            relator: uniqueSorted(all.map(i => i.relator)),
            resolucao: uniqueSorted(all.map(i => i.resolucao)),
            prioridade: priorityOrder.concat(uniqueSorted(all.map(i => i.prioridade)).filter(p => !priorityOrder.includes(p)))
        };
    }

    const combos = {};
    const fold = t => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function createCombo(root) {
        const field = root.getAttribute('data-combo');
        const input = root.querySelector('.combo-input');
        const toggle = root.querySelector('.combo-toggle');
        const list = root.querySelector('.combo-list');
        const strict = root.classList.contains('combo-strict');
        let options = [];
        let shown = [];
        let active = -1;

        const isOpen = () => !list.hidden;

        function render(filterText) {
            const q = fold(filterText || '');
            shown = q ? options.filter(o => fold(o).includes(q)) : options.slice();
            const current = clean(input.value).toLowerCase();
            if (!shown.length) {
                list.innerHTML = `<li class="combo-empty" role="presentation">${strict ? 'Nenhuma opção.' : 'Sem sugestões — será usado o texto digitado.'}</li>`;
                active = -1;
                return;
            }
            list.innerHTML = shown.map((o, i) => {
                const dot = field === 'prioridade' && priorityColors[o] ? `<span class="combo-dot" style="background:${priorityColors[o]}"></span>` : '';
                const sel = clean(o).toLowerCase() === current;
                return `<li class="combo-option${sel ? ' selected' : ''}" role="option" id="editOpt_${field}_${i}" data-i="${i}" aria-selected="${sel}">${dot}<span class="combo-text">${esc(o)}</span><i class="fas fa-check combo-check" aria-hidden="true"></i></li>`;
            }).join('');
            const selIdx = shown.findIndex(o => clean(o).toLowerCase() === current);
            setActive(selIdx >= 0 ? selIdx : (q ? 0 : -1), true);
        }

        function setActive(i, scroll) {
            const items = list.querySelectorAll('.combo-option');
            items.forEach(el => el.classList.remove('active'));
            active = i;
            if (i < 0 || !items[i]) { input.removeAttribute('aria-activedescendant'); return; }
            items[i].classList.add('active');
            input.setAttribute('aria-activedescendant', items[i].id);
            if (scroll && items[i].scrollIntoView) items[i].scrollIntoView({ block: 'nearest' });
        }

        function open(filterText) {
            Object.keys(combos).forEach(k => { if (combos[k] !== api2) combos[k].close(); });
            render(filterText);
            list.hidden = false;
            root.classList.add('open');
            input.setAttribute('aria-expanded', 'true');
            root.classList.remove('drop-up');
            const rect = root.getBoundingClientRect();
            const below = window.innerHeight - rect.bottom, above = rect.top;
            if (below < 250 && above > below) root.classList.add('drop-up');
            const sel = list.querySelector('.combo-option.active');
            if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
        }

        function close() {
            if (list.hidden) return;
            list.hidden = true;
            root.classList.remove('open', 'drop-up');
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
        }

        function choose(i) {
            if (i < 0 || i >= shown.length) return;
            input.value = shown[i];
            setFieldError(field, '');
            close();
            input.focus({ preventScroll: true });
        }

        list.addEventListener('mousedown', e => {
            e.preventDefault();
            const li = e.target.closest('.combo-option');
            if (li) choose(parseInt(li.getAttribute('data-i'), 10));
        });
        list.addEventListener('mousemove', e => {
            const li = e.target.closest('.combo-option');
            if (li) { const i = parseInt(li.getAttribute('data-i'), 10); if (i !== active) setActive(i, false); }
        });
        toggle.addEventListener('mousedown', e => {
            e.preventDefault();
            if (isOpen()) close(); else { input.focus({ preventScroll: true }); open(''); }
        });
        input.addEventListener('mousedown', () => { if (strict) { if (isOpen()) close(); else open(''); } });
        input.addEventListener('focus', () => { if (strict && !isOpen()) open(''); });
        input.addEventListener('input', () => { setFieldError(field, ''); if (!strict) open(input.value); });
        input.addEventListener('blur', () => close());
        input.addEventListener('keydown', e => {
            const k = e.key;
            if (k === 'ArrowDown' || k === 'ArrowUp') {
                e.preventDefault();
                if (!isOpen()) { open(''); return; }
                if (!shown.length) return;
                const n = shown.length;
                setActive(k === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n, true);
            } else if (k === 'Enter') {
                if (isOpen() && active >= 0) { e.preventDefault(); choose(active); }
            } else if (k === 'Escape') {
                if (isOpen()) { e.preventDefault(); e.stopPropagation(); close(); }
            } else if (k === 'Tab') {
                close();
            } else if (strict && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const i = options.findIndex(o => fold(o).startsWith(fold(k)));
                if (i >= 0) { if (!isOpen()) open(''); setActive(i, true); }
            }
        });

        const api2 = {
            setOptions(values) { options = values.slice(); },
            close,
            get value() { return input.value; },
            set value(v) { input.value = v == null ? '' : v; }
        };
        combos[field] = api2;
        return api2;
    }

    function closeAllCombos() { Object.keys(combos).forEach(k => combos[k].close()); }

    function setFieldError(field, message) {
        const input = $('edit_' + field), err = $('editErr_' + field);
        if (!input || !err) return;
        err.textContent = message || '';
        err.hidden = !message;
        if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }

    function clearErrors() {
        FIELDS.forEach(f => setFieldError(f, ''));
        const box = $('editFormMsg'); box.hidden = true; box.textContent = '';
    }

    function showFormMessage(text) {
        const box = $('editFormMsg'); box.textContent = text; box.hidden = !text;
    }

    function showToast(text, type) {
        let el = $('appToast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'appToast'; el.className = 'app-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
            document.body.appendChild(el);
        }
        el.textContent = text;
        el.className = 'app-toast show' + (type ? ' app-toast-' + type : '');
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove('show'), 4200);
    }

    function openEditTicket(chave) {
        const issue = allIssues.find(i => i.chave === chave);
        if (!issue) { showToast('Chamado não encontrado na visão atual.', 'error'); return; }
        if (!canEditMonths()) return;
        editingMonths = getSavedMonths();
        const fresh = [...selectedMonthKeys].map(key => editingMonths[key]).filter(Boolean)
            .sort((a,b) => monthSortIndex(a.mes,a.ano)-monthSortIndex(b.mes,b.ano))
            .flatMap(m => m.issues).filter(i => i.chave === chave).at(-1);
        if (!fresh || !FIELDS.every(field => clean(issue[field]) === clean(fresh[field]))) {
            monthNotice('O chamado mudou. Atualize a página antes de editar.');
            return;
        }
        editingChave = chave;
        clearErrors();
        const known = collectKnown();
        combos.setor.setOptions(known.setor);
        combos.relator.setOptions(known.relator);
        combos.resolucao.setOptions(known.resolucao);
        combos.prioridade.setOptions(known.prioridade);
        $('editChave').textContent = issue.chave;
        $('edit_resumo').value = issue.resumo || '';
        $('edit_setor').value = issue.setor || '';
        $('edit_relator').value = issue.relator || '';
        $('edit_prioridade').value = issue.prioridade || '';
        $('edit_resolucao').value = issue.resolucao || '';
        $('edit_criado').value = issue.criado || '';
        $('edit_atualizado').value = issue.atualizado || '';
        $('editSaveBtn').disabled = false;
        lockScroll();
        $('editTicketModal').classList.add('open');
        setTimeout(() => $('edit_resumo').focus({ preventScroll: true }), 60);
    }

    function closeEditTicketModal() {
        const modal = $('editTicketModal');
        if (!modal || !modal.classList.contains('open') || saving) return;
        closeAllCombos();
        modal.classList.remove('open');
        unlockScroll();
        editingChave = null;
    }

    function refreshViewAfterEdit(chave, values) {
        allIssues = allIssues.map(i => i.chave === chave ? Object.assign({}, i, values) : i);
        config.resolvedTypes = new Set(allIssues.map(i => i.resolucao).filter(Boolean));

        const labels = new Set(allIssues.map(i => i.setor && i.setor.trim() ? i.setor : NOT_INFORMED));
        const next = new Map();
        labels.forEach(l => next.set(l, activeSectors.has(l) ? activeSectors.get(l) : true));
        activeSectors = next;
        buildSetorColorMap();

        const ids = ['filterRelator', 'filterSetor', 'filterPrioridade', 'filterResolucao'];
        const before = ids.map(id => $(id).value);
        const page = currentPage;
        populateFilters();
        let filterChanged = false;
        ids.forEach((id, n) => {
            const el = $(id);
            if ([...el.options].some(o => o.value === before[n])) el.value = before[n];
            else if (before[n] !== 'all') filterChanged = true;
        });
        updateDashboard();
        currentPage = Math.max(1, Math.min(page, Math.ceil(currentRows.length / pageSize) || 1));
        renderTablePage();
        const badgeTotal = $('badgeTotal'); if (badgeTotal) badgeTotal.textContent = allIssues.length;
        if (filterChanged) saveUIPrefs();
        return filterChanged;
    }

    async function onEditSubmit(event) {
        event.preventDefault();
        if (saving || !editingChave) return;
        clearErrors();
        const known = collectKnown();
        const result = validateTicket({
            resumo: $('edit_resumo').value, setor: $('edit_setor').value, relator: $('edit_relator').value,
            prioridade: $('edit_prioridade').value, resolucao: $('edit_resolucao').value,
            criado: $('edit_criado').value, atualizado: $('edit_atualizado').value
        }, known);
        if (!result.ok) {
            Object.keys(result.errors).forEach(f => setFieldError(f, result.errors[f]));
            const first = FIELDS.find(f => result.errors[f]);
            if (first) $('edit_' + first).focus();
            return;
        }
        const chave = editingChave;
        const current = allIssues.find(i => i.chave === chave);
        if (current && sameValues(current, result.values)) { closeEditTicketModal(); showToast('Nenhuma alteração para salvar.'); return; }

        const updates = patchSavedMonths(editingMonths, chave, result.values);
        const keys = Object.keys(updates);
        if (!keys.length) { showFormMessage('Não foi possível localizar este chamado nos meses salvos. Recarregue a página e tente de novo.'); return; }

        saving = true;
        const btn = $('editSaveBtn');
        btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
        let synced = true;
        try {
            synced = await saveMonthBatch(updates, editingMonths);
        } catch {
            saving = false;
            btn.disabled = false;
            btn.textContent = 'Salvar alterações';
            showFormMessage('Não foi possível registrar a edição. Verifique a permissão, as pendências e o armazenamento do navegador.');
            return;
        }
        saving = false;
        btn.disabled = false; btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Salvar alterações';
        closeEditTicketModal();
        if (synced) refreshViewAfterEdit(chave, result.values);
        showToast(synced ? `Chamado ${chave} atualizado.` : `Chamado ${chave} salvo neste navegador, mas não sincronizou com o servidor. Tente novamente.`, synced ? 'success' : 'error');
    }

    function init() {
        document.querySelectorAll('#editTicketModal [data-combo]').forEach(createCombo);
        $('editTicketForm').addEventListener('submit', onEditSubmit);
        $('tableBody').addEventListener('click', event => {
            const btn = event.target.closest('.btn-row-edit');
            if (btn) openEditTicket(btn.getAttribute('data-chave'));
        });
        document.addEventListener('keydown', event => { if (event.key === 'Escape') closeEditTicketModal(); });
    }

    window.openEditTicket = openEditTicket;
    window.closeEditTicketModal = closeEditTicketModal;
    init();
})();
