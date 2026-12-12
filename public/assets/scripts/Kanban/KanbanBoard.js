// KanbanBoard.js — renderização, filtros, agrupamento e drag-and-drop do Quadro Kanban.
//
// • Dados: KanbanStore (Supabase). Aqui só ficam o estado de tela (agrupamento e filtros).
// • Agrupar por:
//     - Status      → colunas reais do banco (kanban_columns): criar, renomear, reordenar e excluir.
//     - Prioridade  → colunas virtuais; arrastar um cartão altera a prioridade.
//     - Responsável → um cartão por responsável; mover troca a participação da coluna de origem.
// • Drag-and-drop: SortableJS — cartões (entre colunas) e colunas (pela alça, só em "Status").
// • Tarefas arquivadas (is_archived) nunca aparecem no quadro; ver modal "Arquivadas" (KanbanPage).
//
// Depende de: data/KanbanMocks.js, Kanban/KanbanStore.js, Kanban/KanbanCard.js e `Sortable` (CDN).

const KanbanBoard = (function () {
    'use strict';

    const GROUP_PREF_KEY = 'serttel_kanban_groupby';

    /** Campo da tarefa controlado por cada tipo de agrupamento. */
    const GROUPS = {
        status:   { label: 'Status',      field: 'columnId' },
        priority: { label: 'Prioridade',  field: 'priority' },
        assignee: { label: 'Responsável', field: 'assignees' }
    };

    const state = {
        groupBy: 'status',
        filters: { search: '', assignee: 'all', priority: 'all', sector: 'all' }
    };

    let boardEl = null;
    let cardSortables = [];
    let columnSortable = null;
    let pendingRender = false;
    let ready = false;

    const store = KanbanStore;
    const data = store.getData();

    // -------------------- Colunas / filtros --------------------
    /** @returns {KanbanColumnDef[]} */
    function getColumns() {
        if (state.groupBy === 'priority') return KANBAN_PRIORITIES.map(p => ({ id: p, title: p }));
        if (state.groupBy === 'assignee') {
            const cols = store.assigneeNames().map(name => ({ id: name, title: name }));
            cols.push({ id: '', title: 'Sem responsável' });
            return cols;
        }
        return data.columns;
    }

    function normalize(text) {
        return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    }

    function hasAssignee(task, name) {
        const key = store.assigneeKey(name);
        if (isNote(task)) return !key;
        return key ? task.assignees.some(person => store.assigneeKey(person) === key) : task.assignees.length === 0;
    }

    function isInGroup(task, group) {
        return state.groupBy === 'assignee' ? hasAssignee(task, group) : task[GROUPS[state.groupBy].field] === group;
    }

    function matchesFilters(task) {
        const f = state.filters;
        if (f.assignee !== 'all' && !hasAssignee(task, f.assignee)) return false;
        if (f.priority !== 'all' && task.priority !== f.priority) return false;
        if (f.sector !== 'all' && task.sector !== f.sector) return false;
        if (f.search && !normalize(task.key + ' ' + task.summary).includes(normalize(f.search))) return false;
        return true;
    }

    function activeFilterCount() {
        const f = state.filters;
        return ['assignee', 'priority', 'sector'].filter(k => f[k] !== 'all').length;
    }

    /** Tarefa numa coluna privada = "bloco de notas": sem Setor, Prioridade e Responsável. */
    function isNote(task) {
        const col = task && store.findColumn(task.columnId);
        return !!(col && col.isPrivate);
    }

    // -------------------- Renderização --------------------
    function columnTemplate(col, count, editable) {
        const { escapeHtml } = KanbanCard;
        const handle = editable
            ? `<span class="kb-column-handle" title="Arraste para reordenar a coluna" aria-hidden="true"><i class="fas fa-grip-vertical"></i></span>` : '';
        const menu = editable
            ? `<button class="kb-column-menu-btn" type="button" data-col-menu="${escapeHtml(col.id)}" aria-haspopup="menu" aria-label="Ações da coluna ${escapeHtml(col.title)}" title="Ações da coluna"><i class="fas fa-ellipsis" aria-hidden="true"></i></button>` : '';
        const lock = col.isPrivate
            ? `<span class="kb-column-lock" title="Coluna privada: só você vê" role="img" aria-label="Coluna privada: só você vê"><i class="fas fa-lock" aria-hidden="true"></i></span>` : '';
        return `
            <section class="kb-column${col.isPrivate ? ' is-private' : ''}" data-group="${escapeHtml(col.id)}" aria-label="${escapeHtml(col.title)}${col.isPrivate ? ' (privada)' : ''}">
                <header class="kb-column-header">
                    ${handle}
                    ${lock}
                    <h3 class="kb-column-title" ${editable ? 'data-rename-col title="Duplo clique para renomear"' : ''}>${escapeHtml(col.title)}</h3>
                    <span class="kb-count" aria-label="${count} tarefas">${count}</span>
                    <button class="kb-column-add" type="button" data-add="${escapeHtml(col.id)}" aria-label="Adicionar tarefa em ${escapeHtml(col.title)}" title="Adicionar tarefa">
                        <i class="fas fa-plus" aria-hidden="true"></i>
                    </button>
                    ${menu}
                </header>
                <div class="kb-column-body" data-group="${escapeHtml(col.id)}"></div>
            </section>`;
    }

    function addColumnTemplate(isFirst) {
        return `
            <div class="kb-add-column${isFirst ? ' is-first' : ''}" id="kbAddColumn">
                <button class="kb-add-column-btn" type="button" data-add-column>
                    <i class="fas fa-plus" aria-hidden="true"></i> ${isFirst ? 'Criar a primeira coluna' : 'Adicionar Coluna'}
                </button>
            </div>`;
    }

    function emptyEl() {
        const el = document.createElement('div');
        el.className = 'kb-empty';
        el.textContent = (state.filters.search || activeFilterCount()) ? 'Nenhuma tarefa encontrada' : 'Sem tarefas';
        return el;
    }

    function refreshColumn(columnEl) {
        const body = columnEl.querySelector('.kb-column-body');
        const cards = body.querySelectorAll('.kb-card').length;
        const badge = columnEl.querySelector('.kb-count');
        badge.textContent = cards;
        badge.setAttribute('aria-label', `${cards} tarefas`);
        const empty = body.querySelector('.kb-empty');
        if (cards === 0 && !empty) body.appendChild(emptyEl());
        if (cards > 0 && empty) empty.remove();
        columnEl.classList.toggle('is-empty', cards === 0);
    }

    function refreshAllColumns() {
        boardEl.querySelectorAll('.kb-column').forEach(refreshColumn);
    }

    function destroySortables() {
        cardSortables.forEach(s => s.destroy());
        cardSortables = [];
        if (columnSortable) { columnSortable.destroy(); columnSortable = null; }
    }

    function isDragging() { return document.body.classList.contains('kb-is-dragging'); }

    // Enquanto um modal está aberto (ou acabou de fechar, durante a animação de saída) o quadro por trás
    // não é redesenhado: evita travadas em notebooks fracos. O redesenho acontece ao fechar.
    let modalCooldownUntil = 0, modalFlushTimer = null;
    function isModalBusy() {
        return !!document.querySelector('.modal-overlay.open') || Date.now() < modalCooldownUntil;
    }
    /** Chamado pela página quando um modal fecha: agenda o redesenho para depois da animação. */
    function modalClosed() {
        modalCooldownUntil = Date.now() + 260;
        clearTimeout(modalFlushTimer);
        modalFlushTimer = setTimeout(flushPendingRender, 280);
    }

    function render() {
        if (!boardEl || !ready) return;
        if (isDragging() || isModalBusy()) { pendingRender = true; return; }
        pendingRender = false;
        destroySortables();

        const editable = state.groupBy === 'status';
        const columns = getColumns();
        const visible = data.tasks.filter(t => !t.isArchived && matchesFilters(t));

        boardEl.innerHTML = columns.map(col => columnTemplate(col, visible.filter(t => isInGroup(t, col.id)).length, editable)).join('')
            + (editable ? addColumnTemplate(columns.length === 0) : '');
        boardEl.dataset.groupBy = state.groupBy;

        boardEl.querySelectorAll('.kb-column-body').forEach(body => {
            const group = body.dataset.group;
            visible.filter(t => isInGroup(t, group))
                .sort((a, b) => a.position - b.position)
                .forEach(t => body.appendChild(KanbanCard.create(t, data.tags, isNote(t))));
            refreshColumn(body.closest('.kb-column'));
            cardSortables.push(createCardSortable(body));
        });

        if (editable && columns.length) columnSortable = createColumnSortable();
        if (typeof KanbanPage !== 'undefined' && KanbanPage.onDataRendered) KanbanPage.onDataRendered();
    }

    // -------------------- Drag and drop: cartões --------------------
    function createCardSortable(listEl) {
        return Sortable.create(listEl, {
            group: 'kanban',
            draggable: state.groupBy === 'assignee' ? '.kb-card:not(.is-note)' : '.kb-card',
            filter: '.kb-card-menu-btn',   // o botão ⋯ não inicia arrasto
            preventOnFilter: false,
            animation: 180,
            easing: 'cubic-bezier(0.2, 0, 0, 1)',
            ghostClass: 'kb-card-ghost',
            chosenClass: 'kb-card-chosen',
            dragClass: 'kb-card-drag',
            forceFallback: true,
            fallbackOnBody: true,
            fallbackClass: 'kb-card-dragging',
            fallbackTolerance: 3,
            delay: 140,
            delayOnTouchOnly: true,
            touchStartThreshold: 6,
            scrollSensitivity: 60,
            scrollSpeed: 14,
            onStart() { document.body.classList.add('kb-is-dragging'); },
            onMove(evt) {
                boardEl.querySelectorAll('.kb-column.is-drop-target').forEach(c => c.classList.remove('is-drop-target'));
                const col = evt.to.closest('.kb-column');
                if (col) col.classList.add('is-drop-target');
            },
            onEnd(evt) {
                document.body.classList.remove('kb-is-dragging');
                boardEl.querySelectorAll('.kb-column.is-drop-target').forEach(c => c.classList.remove('is-drop-target'));
                handleCardDrop(evt);
            }
        });
    }

    function siblingCard(el, direction) {
        let node = direction === 'next' ? el.nextElementSibling : el.previousElementSibling;
        while (node && !node.classList.contains('kb-card')) {
            node = direction === 'next' ? node.nextElementSibling : node.previousElementSibling;
        }
        return node;
    }

    function columnTitle(id) {
        const col = getColumns().find(c => c.id === id);
        return col ? col.title : id;
    }

    function changeAssignee(task, from, to) {
        const origin = store.assigneeKey(from);
        const assignees = from
            ? task.assignees.map(name => store.assigneeKey(name) === origin ? to : name)
            : [to];
        return store.updateTask(task.id, { assignees });
    }

    function handleCardDrop(evt) {
        const el = evt.item;
        const task = store.findTask(el.dataset.id);
        if (!task) { render(); return; }

        const field = GROUPS[state.groupBy].field;
        const previousGroup = evt.from.dataset.group;
        const newGroup = evt.to.dataset.group;
        const changedGroup = previousGroup !== newGroup;
        if (!changedGroup && evt.oldIndex === evt.newIndex) { refreshAllColumns(); flushPendingRender(); return; }

        if (changedGroup && state.groupBy === 'assignee') {
            const request = changeAssignee(task, previousGroup, newGroup);
            render();
            announce(`Responsáveis de ${task.key} atualizados.`);
            request.catch(fail);
            return;
        }

        if (changedGroup) announce(`${task.key} movida para ${columnTitle(newGroup)}.`);

        // A parte síncrona do store já atualiza a memória antes de gravar no banco.
        let request;
        if (state.groupBy === 'status') {
            const next = siblingCard(el, 'next');
            const prev = siblingCard(el, 'prev');
            request = store.moveTask(task.id, newGroup, next ? next.dataset.id : null, prev ? prev.dataset.id : null);
        } else if (changedGroup) {
            // No agrupamento por prioridade, o arrasto só troca esse campo.
            request = store.updateTask(task.id, { [field]: newGroup });
        } else {
            request = Promise.resolve();
        }

        let cardEl = el;
        if (changedGroup) cardEl = KanbanCard.replace(el, store.findTask(task.id), data.tags, isNote(store.findTask(task.id)));
        cardEl.classList.add('kb-card-dropped');
        setTimeout(() => cardEl.classList.remove('kb-card-dropped'), 650);
        refreshAllColumns();
        flushPendingRender();
        request.catch(fail);
    }

    function flushPendingRender() { if (pendingRender) render(); }

    // -------------------- Drag and drop: colunas --------------------
    function createColumnSortable() {
        return Sortable.create(boardEl, {
            draggable: '.kb-column',
            handle: '.kb-column-handle',
            animation: 180,
            ghostClass: 'kb-column-ghost',
            forceFallback: true,
            fallbackOnBody: true,
            fallbackClass: 'kb-column-dragging',
            delay: 140,
            delayOnTouchOnly: true,
            onStart() { document.body.classList.add('kb-is-dragging'); },
            onEnd() {
                document.body.classList.remove('kb-is-dragging');
                const ids = [...boardEl.querySelectorAll(':scope > .kb-column')].map(c => c.dataset.group);
                const same = ids.length === data.columns.length && ids.every((id, i) => id === data.columns[i].id);
                if (!same) store.reorderColumns(ids).catch(fail);
                render();
            }
        });
    }

    // -------------------- Mover pelo teclado (Alt + ← / →) --------------------
    function moveByKeyboard(cardEl, delta) {
        const task = store.findTask(cardEl.dataset.id);
        if (!task || (state.groupBy === 'assignee' && isNote(task))) return;
        const field = GROUPS[state.groupBy].field;
        const columns = getColumns();
        const currentGroup = cardEl.closest('.kb-column-body').dataset.group;
        const current = columns.findIndex(c => c.id === currentGroup);
        const target = columns[current + delta];
        if (!target) return;

        let request;
        if (state.groupBy === 'status') {
            request = store.moveTask(task.id, target.id, store.activeTasks(target.id)[0]?.id || null, null);
        } else if (state.groupBy === 'assignee') {
            request = changeAssignee(task, currentGroup, target.id);
        } else {
            request = store.updateTask(task.id, { [field]: target.id });
        }
        render();
        const cardSelector = `.kb-card[data-id="${CSS.escape(task.id)}"]`;
        const destination = boardEl.querySelector(`.kb-column-body[data-group="${CSS.escape(target.id)}"]`);
        const moved = destination?.querySelector(cardSelector) || boardEl.querySelector(cardSelector);
        if (moved) { moved.focus(); moved.classList.add('kb-card-dropped'); setTimeout(() => moved.classList.remove('kb-card-dropped'), 650); }
        announce(state.groupBy === 'assignee' ? `Responsáveis de ${task.key} atualizados.` : `${task.key} movida para ${target.title}.`);
        request.catch(fail);
    }

    // -------------------- Ações (chamadas pela KanbanPage) --------------------
    function announce(message) {
        const live = document.getElementById('kbLive');
        if (live) live.textContent = message;
        if (typeof KanbanPage !== 'undefined' && KanbanPage.toast) KanbanPage.toast(message);
    }

    /** Erro de gravação: o store já recarregou o estado do banco; mostramos o aviso e redesenhamos. */
    function fail(err) {
        console.error('[Kanban]', err);
        announce((err && err.message) || 'Algo deu errado. Tente novamente.');
        render();
    }

    async function act(fn, successMessage) {
        try {
            const result = await fn();
            render();
            if (successMessage) announce(successMessage);
            return result;
        } catch (err) { fail(err); return null; }
    }

    async function addTask(fields) {
        const task = await act(() => store.createTask(fields));
        if (task) announce(matchesFilters(task) ? `${task.key} criada.` : `${task.key} criada, mas está oculta pelos filtros atuais.`);
        return task;
    }
    /** Envia imagens/PDFs para a tarefa (já criada). Mostra progresso e erro pelo aviso do quadro. */
    async function uploadAttachments(taskId, files) {
        const total = files.length;
        if (!total) return 0;
        announce(total === 1 ? 'Enviando anexo...' : `Enviando ${total} anexos...`);
        try {
            const saved = await store.uploadTaskAttachments(taskId, files);
            render();
            announce(saved === 1 ? 'Anexo enviado.' : `${saved} anexos enviados.`);
            return saved;
        } catch (err) { fail(err); return 0; }
    }

    /** `patch.columnId` move a tarefa para o topo da outra coluna; o resto é gravado como campos. */
    function editTask(id, patch) {
        const { columnId, ...fields } = patch;
        return act(async () => {
            const task = store.findTask(id);
            if (columnId && task && task.columnId !== columnId) {
                const first = store.activeTasks(columnId)[0];
                await store.moveTask(id, columnId, first ? first.id : null, null);
            }
            await store.updateTask(id, fields);
            return store.findTask(id);
        }, 'Tarefa atualizada.');
    }
    function archiveTask(id) {
        const t = store.findTask(id);
        return act(() => store.archiveTask(id), t ? `${t.key} arquivada.` : 'Tarefa arquivada.');
    }
    function deleteTask(id) {
        const t = store.findTask(id);
        return act(() => store.deleteTask(id), t ? `${t.key} excluída.` : 'Tarefa excluída.');
    }
    function restoreTask(id) {
        const t = store.findTask(id);
        return act(() => store.restoreTask(id), t ? `${t.key} restaurada.` : 'Tarefa restaurada.');
    }

    async function addColumn(title, isPrivate) {
        const col = await act(() => store.createColumn(title, !!isPrivate), `Coluna ${isPrivate ? 'privada ' : ''}"${title}" criada.`);
        if (col) boardEl.scrollTo({ left: boardEl.scrollWidth, behavior: 'smooth' });
        return col;
    }
    function renameColumn(id, title) { return act(() => store.renameColumn(id, title), 'Coluna renomeada.'); }
    function moveColumn(id, delta) {
        const ids = data.columns.map(c => c.id);
        const from = ids.indexOf(id);
        const to = from + delta;
        if (from < 0 || to < 0 || to >= ids.length) return Promise.resolve();
        ids.splice(to, 0, ids.splice(from, 1)[0]);
        return act(() => store.reorderColumns(ids));
    }
    function archiveColumn(id) {
        const col = store.findColumn(id);
        return act(() => store.archiveColumn(id), `Coluna${col ? ` "${col.title}"` : ''} arquivada com as tarefas dela.`);
    }
    function restoreColumn(id) {
        const col = store.findColumn(id);
        return act(() => store.restoreColumn(id), `Coluna${col ? ` "${col.title}"` : ''} restaurada.`);
    }
    function deleteColumn(id, moveToId) { return act(() => store.deleteColumn(id, moveToId), 'Coluna excluída.'); }

    function addTag(name, color) { return act(() => store.createTag(name, color)); }
    function editTag(id, patch) { return act(() => store.updateTag(id, patch)); }
    function removeTag(id) { return act(() => store.deleteTag(id), 'Tag excluída.'); }
    function reorderTags(ids) { return act(() => store.reorderTags(ids), 'Ordem das tags atualizada.'); }

    // -------------------- API de tela --------------------
    function setSearch(value) { state.filters.search = value.trim(); render(); }
    function setFilter(name, value) { state.filters[name] = value; render(); }
    function clearFilters() { state.filters.assignee = 'all'; state.filters.priority = 'all'; state.filters.sector = 'all'; render(); }
    function setGroupBy(value) {
        if (!GROUPS[value]) return;
        state.groupBy = value;
        try { localStorage.setItem(GROUP_PREF_KEY, value); } catch (e) { /* ignora */ }
        render();
    }

    function showMessage(html) { boardEl.innerHTML = `<div class="kb-board-message">${html}</div>`; }

    async function start() {
        showMessage('<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Carregando quadro...');
        try {
            await store.init(() => {
                render();
                if (typeof KanbanPage !== 'undefined' && KanbanPage.onRemoteChange) KanbanPage.onRemoteChange();
            });
            ready = true;
            render();
        } catch (err) {
            console.error('[Kanban]', err);
            showMessage(`<i class="fas fa-triangle-exclamation" aria-hidden="true"></i>
                <strong>Não foi possível carregar o quadro.</strong>
                <span>Execute <code>supabase/kanban_schema.sql</code> e depois <code>supabase/kanban_comments.sql</code> no Supabase e confirme que você está logado.</span>
                <button class="kb-btn" type="button" id="kbRetry"><i class="fas fa-rotate-right" aria-hidden="true"></i> Tentar novamente</button>`);
            const retry = document.getElementById('kbRetry');
            if (retry) retry.addEventListener('click', start);
            return;
        }
        if (typeof KanbanPage !== 'undefined' && KanbanPage.onBoardReady) KanbanPage.onBoardReady();
    }

    function init(container) {
        boardEl = container;
        try {
            const saved = localStorage.getItem(GROUP_PREF_KEY);
            if (GROUPS[saved]) state.groupBy = saved;
        } catch (e) { /* ignora */ }

        boardEl.addEventListener('keydown', e => {
            const card = e.target.closest && e.target.closest('.kb-card');
            if (!card || e.target !== card || !e.altKey) return;
            if (e.key === 'ArrowLeft')  { e.preventDefault(); moveByKeyboard(card, -1); }
            if (e.key === 'ArrowRight') { e.preventDefault(); moveByKeyboard(card, 1); }
        });
        start();
    }

    return {
        init, render,
        addTask, editTask, archiveTask, deleteTask, restoreTask, uploadAttachments,
        isNote, modalClosed, flushPendingRender, addColumn, renameColumn, moveColumn, deleteColumn, archiveColumn, restoreColumn,
        addTag, editTag, removeTag, reorderTags,
        setSearch, setFilter, clearFilters, setGroupBy,
        getState: () => state,
        getColumns, activeFilterCount, GROUPS
    };
})();
