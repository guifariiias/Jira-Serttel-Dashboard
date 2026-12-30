
const KanbanPage = (function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const PREFS_STORAGE_KEY = 'jira_dashboard_prefs';

    function readPrefs() {
        try { return JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY) || '{}') || {}; } catch (e) { return {}; }
    }

    function applyTheme(theme) {
        const isDark = theme === 'dark';
        document.body.classList.toggle('theme-dark', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        const btn = $('themeToggleBtn');
        const icon = $('themeToggleIcon');
        if (btn) {
            btn.setAttribute('aria-pressed', String(isDark));
            btn.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
        }
        if (icon) icon.className = isDark ? 'fas fa-sun theme-toggle-sun' : 'fas fa-moon theme-toggle-moon';
    }

    function toggleTheme() {
        const next = document.body.classList.contains('theme-dark') ? 'light' : 'dark';
        const prefs = readPrefs();
        prefs.theme = next;
        try { localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs)); } catch (e) {   }
        applyTheme(next);
    }

    let toastTimer = null;
    function toast(message) {
        const el = $('kbToast');
        if (!el) return;
        el.textContent = message;
        el.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
    }

    const popovers = [];

    function closePopovers(except) {
        popovers.forEach(p => {
            if (p === except) return;
            p.panel.classList.remove('open');
            p.button.setAttribute('aria-expanded', 'false');
        });
    }

    function bindPopover(button, panel) {
        const pop = { button, panel };
        popovers.push(pop);
        button.addEventListener('click', e => {
            e.stopPropagation();
            const willOpen = !panel.classList.contains('open');
            closePopovers(pop);
            panel.classList.toggle('open', willOpen);
            button.setAttribute('aria-expanded', String(willOpen));
        });
        panel.addEventListener('click', e => e.stopPropagation());
    }

    function fillSelect(select, values, allLabel) {
        select.innerHTML = (allLabel ? `<option value="all">${allLabel}</option>` : '')
            + values.map(v => `<option value="${KanbanCard.escapeHtml(v)}">${KanbanCard.escapeHtml(v)}</option>`).join('');
    }

    function syncFilterButton() {
        const count = KanbanBoard.activeFilterCount();
        const badge = $('kbFilterCount');
        badge.textContent = count;
        badge.hidden = count === 0;
        $('kbFilterBtn').classList.toggle('has-active', count > 0);
    }

    function syncGroupMenu() {
        const current = KanbanBoard.getState().groupBy;
        $('kbGroupLabel').textContent = KanbanBoard.GROUPS[current].label;
        document.querySelectorAll('#kbGroupMenu [data-group]').forEach(btn => {
            const active = btn.dataset.group === current;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', String(active));
        });
    }

    function bindToolbar() {
        let searchTimer = null;
        const search = $('kbSearch');
        const clear = $('kbSearchClear');
        search.addEventListener('input', () => {
            clear.hidden = search.value === '';
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => KanbanBoard.setSearch(search.value), 120);
        });
        clear.addEventListener('click', () => {
            search.value = '';
            clear.hidden = true;
            KanbanBoard.setSearch('');
            search.focus();
        });

        fillSelect($('kbFilterAssignee'), store.assigneeNames(), 'Todos');
        fillSelect($('kbFilterPriority'), KANBAN_PRIORITIES, 'Todas');
        fillSelect($('kbFilterSector'), KANBAN_SECTORS, 'Todos');
        bindPopover($('kbFilterBtn'), $('kbFilterPanel'));
        [['kbFilterAssignee', 'assignee'], ['kbFilterPriority', 'priority'], ['kbFilterSector', 'sector']].forEach(([id, name]) => {
            $(id).addEventListener('change', e => { KanbanBoard.setFilter(name, e.target.value); syncFilterButton(); });
        });
        $('kbFilterClear').addEventListener('click', () => {
            ['kbFilterAssignee', 'kbFilterPriority', 'kbFilterSector'].forEach(id => { $(id).value = 'all'; });
            KanbanBoard.clearFilters();
            syncFilterButton();
        });

        bindPopover($('kbGroupBtn'), $('kbGroupMenu'));
        document.querySelectorAll('#kbGroupMenu [data-group]').forEach(btn => {
            btn.addEventListener('click', () => {
                KanbanBoard.setGroupBy(btn.dataset.group);
                syncGroupMenu();
                closePopovers();
            });
        });
        syncGroupMenu();

        document.addEventListener('click', () => { closePopovers(); closeMenu(); });
    }

    const esc = v => KanbanCard.escapeHtml(v);
    const store = KanbanStore;

    function openModal(el) { el.classList.add('open'); }
    function closeModal(el) {
        el.classList.remove('open');
        KanbanBoard.modalClosed();
        if (el.id === 'kbTagsModal' && isOpen($('kbTaskModal')) && !viewingArchivedTask) {
            const checked = [...$('kbTaskTags').querySelectorAll('input:checked')].map(i => i.value);
            renderTagOptions(checked);
            $('kbTaskManageTags').focus({ preventScroll: true });
        }
        if (el.id === 'kbTaskModal') {
            taskFormVersion++;
            taskDraftBaseline = null;
            discardTaskAction = null;
            window.removeEventListener('beforeunload', warnBeforeTaskNavigation);
            if ($('kbTaskDiscardDialog').open) $('kbTaskDiscardDialog').close();
            setModalLoading(0);
            activeCommentTaskId = null;
            commentRequestId += 1;
            resetPendingFiles();
            const archiveId = archiveReturnId;
            archiveReturnId = null;
            if (archiveId) {
                openArchiveModal();
                const entry = $('kbArchiveList').querySelector(`[data-view-archived="${CSS.escape(archiveId)}"]`);
                (entry || $('kbArchiveClose')).focus();
            }
        }
        if (el.id === 'kbImageLightbox') {
            $('kbImageLightboxImg').removeAttribute('src');
            $('kbImageLightboxImg').alt = '';
        }
    }
    function isOpen(el) { return !!el && el.classList.contains('open'); }

    function fillOptions(select, options, selected) {
        select.innerHTML = options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
        if (selected != null) select.value = selected;
    }

    let menuEl = null;
    let menuAnchor = null;

    function closeMenu() {
        if (menuEl) { menuEl.remove(); menuEl = null; }
        if (menuAnchor) { menuAnchor.setAttribute('aria-expanded', 'false'); menuAnchor = null; }
    }

    function showMenu(anchor, items) {
        closeMenu();
        closePopovers();
        menuEl = document.createElement('div');
        menuEl.className = 'kb-menu';
        menuEl.setAttribute('role', 'menu');
        items.forEach(item => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('role', 'menuitem');
            btn.className = 'kb-menu-item' + (item.danger ? ' is-danger' : '');
            btn.disabled = !!item.disabled;
            btn.innerHTML = `<i class="fas ${item.icon}" aria-hidden="true"></i><span>${esc(item.label)}</span>`;
            btn.addEventListener('click', e => { e.stopPropagation(); closeMenu(); item.onClick(); });
            menuEl.appendChild(btn);
        });
        document.body.appendChild(menuEl);

        const rect = anchor.getBoundingClientRect();
        const w = menuEl.offsetWidth;
        const h = menuEl.offsetHeight;
        const left = Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8));
        let top = rect.bottom + 6;
        if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 6);
        menuEl.style.left = left + 'px';
        menuEl.style.top = top + 'px';
        anchor.setAttribute('aria-expanded', 'true');
        menuAnchor = anchor;
        const first = menuEl.querySelector('button:not(:disabled)');
        if (first) first.focus();

        menuEl.addEventListener('keydown', e => {
            const buttons = [...menuEl.querySelectorAll('button:not(:disabled)')];
            const i = buttons.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
            if (e.key === 'ArrowUp')   { e.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
            if (e.key === 'Escape')    { e.stopPropagation(); const a = menuAnchor; closeMenu(); if (a) a.focus(); }
        });
    }

    function openCardMenu(btn) {
        const id = btn.dataset.cardMenu;
        showMenu(btn, [
            { label: 'Comentários',      icon: 'fa-comment',      onClick: () => openComments(id) },
            { label: 'Editar tarefa',    icon: 'fa-pen',         onClick: () => openTaskModal({ taskId: id }) },
            { label: 'Arquivar tarefa',  icon: 'fa-box-archive', onClick: () => KanbanBoard.archiveTask(id) },
            { label: 'Excluir tarefa',   icon: 'fa-trash',       danger: true, onClick: () => openTaskDelete(id) }
        ]);
    }

    let activeCommentTaskId = null;
    let commentRequestId = 0;

    function commentDisplayName(comment) {
        if (comment.username) return comment.username;
        const legacyName = String(comment.author_name || '').trim();
        return legacyName && !legacyName.includes('@') ? legacyName : 'Usuário';
    }

    function linkifyText(text) {
        const escaped = esc(text);
        return escaped.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi, match => {
            let url = match, tail = '';
            for (;;) {
                const entity = url.match(/(&quot;|&#39;|&lt;|&gt;)$/);
                if (entity) { tail = entity[1] + tail; url = url.slice(0, -entity[1].length); continue; }
                const last = url.slice(-1);
                if (/[.,;:!?\]]/.test(last)
                    || (last === ')' && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length)) {
                    tail = last + tail; url = url.slice(0, -1); continue;
                }
                break;
            }
            if (!/[\w]/.test(url.replace(/^(https?:\/\/|www\.)/i, ''))) return match;
            const href = /^https?:\/\//i.test(url) ? url : 'https://' + url;
            return `<a class="kb-comment-link" href="${href}" target="_blank" rel="noopener noreferrer">${url}</a>${tail}`;
        });
    }

    function renderComments(comments) {
        const list = $('kbCommentList');
        $('kbCommentCount').textContent = comments.length ? `(${comments.length})` : '';
        if (!comments.length) {
            list.innerHTML = '<li class="kb-comments-empty"><i class="far fa-comment-dots" aria-hidden="true"></i><span>Ainda não há comentários nesta tarefa.</span></li>';
            return;
        }
        const userId = typeof currentAuthUser !== 'undefined' && currentAuthUser ? currentAuthUser.id : null;
        list.innerHTML = comments.map(comment => {
            const authorName = commentDisplayName(comment);
            const date = new Date(comment.created_at);
            const dateLabel = Number.isNaN(date.getTime()) ? '' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
            const commentFiles = (comment.images || []).filter(file => file.url);
            const missing = (comment.images || []).some(file => !file.url)
                ? '<button type="button" class="kb-btn" data-retry-media>Arquivo indisponível. Tentar novamente</button>' : '';
            const docs = commentFiles.filter(file => file.kind === 'pdf').map((file, index) => `
                <a class="kb-comment-doc" data-link-time="${Date.now()}" href="${esc(file.url)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir PDF ${index + 1} do comentário de ${esc(authorName)}">
                    <i class="far fa-file-pdf" aria-hidden="true"></i><span>Documento PDF ${index + 1}</span><small>${esc(formatBytes(file.byteSize))}</small>
                </a>`).join('');
            const images = commentFiles.filter(image => image.kind !== 'pdf').map(image => `
                <button class="kb-comment-image" type="button" data-comment-image="${esc(image.url)}" aria-label="Ampliar imagem do comentário de ${esc(authorName)}">
                    <img src="${esc(image.url)}" alt="Imagem anexada ao comentário de ${esc(authorName)}" loading="lazy" decoding="async">
                </button>`).join('');
            return `<li class="kb-comment">
                ${KanbanCard.avatarHtml(authorName, comment.avatarUrl)}
                <div class="kb-comment-body">
                    <div class="kb-comment-meta"><strong>${esc(authorName)}</strong><time datetime="${esc(comment.created_at)}">${esc(dateLabel)}</time>
                        ${!viewingArchivedTask && userId && comment.user_id === userId ? `<button class="kb-comment-delete" type="button" data-delete-comment="${esc(comment.id)}" aria-label="Excluir comentário" title="Excluir comentário"><i class="fas fa-trash" aria-hidden="true"></i></button>` : ''}
                    </div>
                    <p class="kb-comment-content">${linkifyText(comment.content)}</p>
                ${images ? `<div class="kb-comment-images">${images}</div>` : ''}
                ${docs || missing ? `<div class="kb-comment-docs">${missing}${docs}</div>` : ''}
                </div>
            </li>`;
        }).join('');
    }

    let loadingPending = 0;
    function setModalLoading(count) {
        loadingPending = count;
        const box = $('kbTaskModal').querySelector('.kb-task-modal');
        box.classList.toggle('is-loading', count > 0);
        box.setAttribute('aria-busy', count > 0 ? 'true' : 'false');
    }
    function finishModalLoad() { if (loadingPending > 0) setModalLoading(loadingPending - 1); }

    function commentsSkeletonHtml() {
        const row = widths => `
            <li class="kb-skel-comment" aria-hidden="true">
                <span class="kb-skel kb-skel-avatar"></span>
                <span class="kb-skel-lines">${widths.map(w => `<span class="kb-skel kb-skel-line" style="width:${w}%"></span>`).join('')}</span>
            </li>`;
        return `<li class="kb-comments-loading" role="status"><span class="sr-only">Carregando comentários…</span></li>`
            + row([34, 92, 64]) + row([28, 78]) + row([40, 86, 52]);
    }
    function attachmentsSkeletonHtml() {
        return '<li class="kb-skel-attach" aria-hidden="true"><span class="kb-skel kb-skel-thumb"></span><span class="kb-skel-lines"><span class="kb-skel kb-skel-line" style="width:55%"></span><span class="kb-skel kb-skel-line" style="width:30%"></span></span></li>';
    }

    async function refreshTaskComments(taskId) {
        const requestId = ++commentRequestId;
        try {
            const comments = await store.listComments(taskId);
            if (requestId === commentRequestId && activeCommentTaskId === taskId && isOpen($('kbTaskModal'))) {
                renderComments(comments);
                finishModalLoad();
                $('kbCommentList').setAttribute('aria-busy', 'false');
                $('kbCommentList').scrollTop = $('kbCommentList').scrollHeight;
                $('kbCommentError').textContent = '';
            }
        } catch (error) {
            if (requestId !== commentRequestId || activeCommentTaskId !== taskId) return;
            finishModalLoad();
            $('kbCommentList').setAttribute('aria-busy', 'false');
            $('kbCommentList').innerHTML = `<li class="kb-comments-error"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i> ${esc(error.message || 'Não foi possível carregar os comentários.')}
                <button class="kb-link-btn" type="button" data-retry-comments>Tentar novamente</button></li>`;
            console.error('[Kanban] Falha ao carregar comentários.', error);
        }
    }

    async function openComments(taskId) {
        const task = store.findTask(taskId);
        if (!task) { toast('A tarefa não está mais disponível.'); return; }
        openTaskModal({ taskId, focusComments: true });
    }

    function bindCommentsModal() {
        const modal = $('kbTaskModal');
        $('kbCommentList').addEventListener('click', e => {
            if (!e.target.closest('[data-retry-comments]') || !activeCommentTaskId) return;
            $('kbCommentList').innerHTML = commentsSkeletonHtml();
            $('kbCommentList').setAttribute('aria-busy', 'true');
            refreshTaskComments(activeCommentTaskId);
        });
        modal.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : null;
            const image = target && target.closest('[data-comment-image]');
            if (image) {
                $('kbImageLightboxImg').src = image.dataset.commentImage;
                $('kbImageLightboxImg').alt = image.querySelector('img').alt;
                openModal($('kbImageLightbox'));
            }

            const deleteButton = target && target.closest('[data-delete-comment]');
            if (deleteButton && !viewingArchivedTask) {
                const taskId = activeCommentTaskId;
                if (!taskId || deleteButton.disabled) return;
                if (!window.confirm('Excluir este comentário?')) return;
                deleteButton.disabled = true;
                store.deleteComment(taskId, deleteButton.dataset.deleteComment)
                    .then(async () => {
                        if (activeCommentTaskId === taskId) await refreshTaskComments(taskId);
                        KanbanBoard.render();
                        toast('Comentário excluído.');
                    })
                    .catch(async error => {
                        console.error('[Kanban] Falha ao excluir comentário.', error);
                        if (activeCommentTaskId === taskId) await refreshTaskComments(taskId);
                        $('kbCommentError').textContent = error.message || 'Não foi possível excluir o comentário.';
                    });
            }
        });
        $('kbImageLightboxClose').addEventListener('click', () => closeModal($('kbImageLightbox')));
        $('kbImageLightbox').addEventListener('click', event => {
            if (event.target === $('kbImageLightbox')) closeModal($('kbImageLightbox'));
        });
        $('kbCommentImages').addEventListener('change', () => {
            const count = $('kbCommentImages').files.length;
            $('kbCommentImagesLabel').textContent = count ? `${count} selecionada(s)` : 'Selecionar arquivos';
            $('kbCommentImages').closest('.kb-comment-upload').classList.toggle('has-files', count > 0);
            $('kbCommentError').textContent = count > 5 ? 'Anexe no máximo 5 arquivos por comentário.' : '';
        });
        let commentDraft;
        $('kbCommentForm').addEventListener('submit', async event => {
            event.preventDefault();
            const taskId = activeCommentTaskId;
            const version = taskFormVersion;
            const content = $('kbCommentContent').value.trim();
            const files = Array.from($('kbCommentImages').files);
            const error = $('kbCommentError');
            const submit = $('kbCommentSubmit');
            error.textContent = '';
            if (!taskId || viewingArchivedTask || submit.disabled || $('kbTaskSubmit').disabled) return;
            if (!content) { error.textContent = 'Escreva o conteúdo do comentário.'; $('kbCommentContent').focus(); return; }
            if (content.length > 2000) { error.textContent = 'O comentário pode ter no máximo 2.000 caracteres.'; return; }
            if (files.length > 5) { error.textContent = 'Anexe no máximo 5 arquivos por comentário.'; return; }

            submit.disabled = true;
            submit.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i><span>Enviando...</span>';
            try {
                if (!commentDraft || commentDraft.taskId !== taskId || commentDraft.content !== content ||
                    commentDraft.files.length !== files.length || files.some((file,i) => file !== commentDraft.files[i])) {
                    commentDraft = { taskId, content, files, id: crypto.randomUUID() };
                }
                await store.createComment(taskId, content, files, commentDraft.id);
                commentDraft = null;
                if (version !== taskFormVersion) return;
                $('kbCommentContent').value = '';
                $('kbCommentImages').value = '';
                $('kbCommentImagesLabel').textContent = 'Selecionar arquivos';
                $('kbCommentImages').closest('.kb-comment-upload').classList.remove('has-files');
                await refreshTaskComments(taskId);
                KanbanBoard.render();
                toast('Comentário adicionado.');
            } catch (saveError) {
                if (version === taskFormVersion) error.textContent = saveError.message || 'Não foi possível adicionar o comentário.';
                console.error('[Kanban] Falha ao adicionar comentário.', saveError);
            } finally {
                submit.disabled = false;
                submit.innerHTML = '<i class="fas fa-paper-plane" aria-hidden="true"></i><span>Comentar</span>';
            }
        });
    }

    function bindAvatarProtection() {
        const protectedEvents = ['contextmenu', 'dragstart', 'copy', 'cut', 'selectstart'];
        protectedEvents.forEach(type => {
            document.addEventListener(type, event => {
                const target = event.target;
                if (!target || typeof target.closest !== 'function'
                    || !target.closest('.kb-avatar, .kb-header-avatar, .kb-profile-photo-preview')) return;
                event.preventDefault();
                event.stopPropagation();
            }, true);
        });
    }

    let deletingTaskId = null;

    function openTaskDelete(taskId) {
        const task = store.findTask(taskId);
        if (!task) return;
        if (store.isTaskArchived(task)) { toast('Tarefas arquivadas são somente leitura.'); return; }
        deletingTaskId = task.id;
        $('kbTaskDeleteText').textContent = `Tem certeza que deseja excluir ${task.key} — ${task.summary}? Esta ação também removerá os comentários e as imagens anexadas.`;
        openModal($('kbTaskDeleteModal'));
    }

    function bindTaskDelete() {
        const modal = $('kbTaskDeleteModal');
        const close = () => {
            closeModal(modal);
            deletingTaskId = null;
        };
        $('kbTaskDeleteCancel').addEventListener('click', close);
        modal.addEventListener('click', event => { if (event.target === modal) close(); });
        $('kbTaskDeleteConfirm').addEventListener('click', async () => {
            const id = deletingTaskId;
            if (!id) return;
            const button = $('kbTaskDeleteConfirm');
            button.disabled = true;
            await KanbanBoard.deleteTask(id);
            if (!store.findTask(id)) close();
            button.disabled = false;
        });
    }

    function openColumnMenu(btn) {
        const id = btn.dataset.colMenu;
        const columns = store.getData().columns;
        const index = columns.findIndex(c => c.id === id);
        showMenu(btn, [
            { label: 'Renomear coluna',        icon: 'fa-pen',         onClick: () => { const t = document.querySelector(`.kb-column[data-group="${CSS.escape(id)}"] [data-rename-col]`); if (t) startRename(t); } },
            { label: 'Mover para a esquerda',  icon: 'fa-arrow-left',  disabled: index <= 0,                  onClick: () => KanbanBoard.moveColumn(id, -1) },
            { label: 'Mover para a direita',   icon: 'fa-arrow-right', disabled: index >= columns.length - 1, onClick: () => KanbanBoard.moveColumn(id, 1) },
            { label: 'Arquivar coluna',        icon: 'fa-box-archive',                                      onClick: () => openColumnArchive(id) },
            { label: 'Excluir coluna',         icon: 'fa-trash',       danger: true,                         onClick: () => openColumnDelete(id) }
        ]);
    }

    function startRename(titleEl) {
        const columnEl = titleEl.closest('.kb-column');
        const id = columnEl.dataset.group;
        const col = store.findColumn(id);
        if (!col) return;
        const input = document.createElement('input');
        input.className = 'kb-column-title-input';
        input.value = col.title;
        input.maxLength = 40;
        input.setAttribute('aria-label', 'Nome da coluna');
        titleEl.replaceWith(input);
        input.focus();
        input.select();
        let done = false;
        const finish = save => {
            if (done) return;
            done = true;
            const value = input.value.trim();
            if (save && value && value !== col.title) KanbanBoard.renameColumn(id, value);
            else KanbanBoard.render();
        };
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter')  { e.preventDefault(); finish(true); }
            if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
        });
        input.addEventListener('blur', () => finish(true));
    }

    function showAddColumnForm() {
        const box = $('kbAddColumn');
        if (!box) return;
        box.classList.add('is-editing');
        box.innerHTML = `
            <form class="kb-add-column-form" novalidate>
                <input class="kb-input" type="text" maxlength="40" placeholder="Nome da coluna" aria-label="Nome da nova coluna" autocomplete="off" required>
                <label class="kb-private-opt">
                    <input type="checkbox" data-private-col>
                    <span><i class="fas fa-lock" aria-hidden="true"></i> Coluna privada <small>(só você vê esta coluna e as tarefas dela)</small></span>
                </label>
                <div class="kb-add-column-actions">
                    <button class="kb-btn kb-btn-primary" type="submit">Adicionar</button>
                    <button class="kb-btn" type="button" data-cancel-add>Cancelar</button>
                </div>
            </form>`;
        const form = box.querySelector('form');
        const input = form.querySelector('input');
        box.scrollIntoView({ block: 'nearest', inline: 'end', behavior: 'smooth' });
        input.focus();
        form.addEventListener('submit', e => {
            e.preventDefault();
            const title = input.value.trim();
            if (!title) { input.focus(); return; }
            const isPrivate = form.querySelector('[data-private-col]').checked;
            input.disabled = true;
            KanbanBoard.addColumn(title, isPrivate);
        });
        input.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); KanbanBoard.render(); } });
        box.querySelector('[data-cancel-add]').addEventListener('click', () => KanbanBoard.render());
    }

    let archivingColumnId = null;

    function openColumnArchive(id) {
        const col = store.findColumn(id);
        if (!col) return;
        const uid = typeof currentAuthUser !== 'undefined' && currentAuthUser ? currentAuthUser.id : null;
        if (col.ownerId && col.ownerId !== uid) { announce('Só quem criou a coluna pode arquivá-la.'); return; }
        archivingColumnId = id;
        const count = store.getData().tasks.filter(t => t.columnId === id && !t.isArchived).length;
        $('kbColArchiveText').innerHTML = `A coluna <strong>${esc(col.title)}</strong> sai do quadro`
            + `${count ? ` e as <strong>${count}</strong> tarefa${count > 1 ? 's' : ''} ativa${count > 1 ? 's' : ''} dela ser${count > 1 ? 'ão arquivadas' : 'á arquivada'} junto` : ''}. `
            + `Depois de arquivada, <strong>só você</strong> (quem criou a coluna) a vê e pode restaurá-la, em "Arquivadas".`
            + (col.ownerId ? '' : ' Esta coluna é anterior às colunas privadas e passará a ser sua.');
        openModal($('kbColArchiveModal'));
    }

    function bindColumnArchive() {
        const modal = $('kbColArchiveModal');
        const close = () => { closeModal(modal); archivingColumnId = null; };
        $('kbColArchiveCancel').addEventListener('click', close);
        modal.addEventListener('click', e => { if (e.target === modal) close(); });
        $('kbColArchiveConfirm').addEventListener('click', async () => {
            const id = archivingColumnId;
            if (!id) return;
            const button = $('kbColArchiveConfirm');
            button.disabled = true;
            close();
            await KanbanBoard.archiveColumn(id);
            button.disabled = false;
        });
    }

    let deletingColumnId = null;

    function openColumnDelete(id) {
        const col = store.findColumn(id);
        if (!col) return;
        const tasks = store.getData().tasks.filter(t => t.columnId === id);
        if (tasks.some(store.isTaskArchived)) {
            toast('Restaure as tarefas arquivadas desta coluna antes de excluí-la.');
            return;
        }
        deletingColumnId = id;
        const others = store.getData().columns.filter(c => c.id !== id && !!c.isPrivate === !!col.isPrivate);

        $('kbColDeleteText').innerHTML = tasks.length === 0
            ? `A coluna <strong>${esc(col.title)}</strong> está vazia e será excluída.`
            : `A coluna <strong>${esc(col.title)}</strong> tem <strong>${tasks.length}</strong> tarefa${tasks.length > 1 ? 's' : ''}.`
              + ` O que fazer com ${tasks.length > 1 ? 'elas' : 'ela'}?`;

        const options = others.map(c => ({ value: c.id, label: `Mover para "${c.title}"` }));
        options.push({ value: '', label: 'Excluir as tarefas permanentemente' });
        fillOptions($('kbColDeleteMove'), options, others.length ? others[0].id : '');
        $('kbColDeleteMoveWrap').hidden = tasks.length === 0;
        openModal($('kbColDeleteModal'));
    }

    function bindColumnDelete() {
        $('kbColDeleteCancel').addEventListener('click', () => closeModal($('kbColDeleteModal')));
        $('kbColDeleteModal').addEventListener('click', e => { if (e.target === $('kbColDeleteModal')) closeModal($('kbColDeleteModal')); });
        $('kbColDeleteConfirm').addEventListener('click', async () => {
            const id = deletingColumnId;
            if (!id) return;
            const wrapHidden = $('kbColDeleteMoveWrap').hidden;
            const moveTo = wrapHidden ? null : ($('kbColDeleteMove').value || null);
            closeModal($('kbColDeleteModal'));
            deletingColumnId = null;
            await KanbanBoard.deleteColumn(id, moveTo);
        });
    }

    let pendingFiles = [];
    let savedAttachments = [];
    let attachmentsLoaded = false;
    let attachmentsRequestId = 0;
    let pendingSeq = 0;

    function formatBytes(bytes) {
        const n = Number(bytes) || 0;
        if (n < 1024) return `${n} B`;
        if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
        return `${(n / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    }

    function attachmentItemHtml(item) {
        const thumb = item.kind === 'image' && item.url
            ? `<button class="kb-attach-thumb" type="button" data-comment-image="${esc(item.url)}" aria-label="Ampliar ${esc(item.name)}"><img src="${esc(item.url)}" alt="${esc(item.name)}"></button>`
            : `<span class="kb-attach-thumb is-file" aria-hidden="true"><i class="far ${item.kind === 'pdf' ? 'fa-file-pdf' : 'fa-file-image'}"></i></span>`;
        const name = !item.pending && item.url
            ? `<a class="kb-attach-name" data-link-time="${Date.now()}" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" title="Abrir ${esc(item.name)}">${esc(item.name)}</a>`
            : `<span class="kb-attach-name">${esc(item.name)}</span>${item.pending ? '' : '<button type="button" class="kb-btn" data-retry-media>Tentar novamente</button>'}`;
        const meta = `${item.kind === 'pdf' ? 'PDF' : 'Imagem'} · ${formatBytes(item.size)}${item.pending ? ' · será enviado ao salvar' : ''}`;
        const action = item.pending
            ? `data-remove-pending="${esc(item.key)}" aria-label="Remover ${esc(item.name)} da lista" title="Remover"`
            : `data-delete-attachment="${esc(item.key)}" aria-label="Excluir anexo ${esc(item.name)}" title="Excluir anexo"`;
        return `<li class="kb-attach-item${item.pending ? ' is-pending' : ''}">${thumb}
            <span class="kb-attach-info">${name}<small>${esc(meta)}</small></span>
            ${viewingArchivedTask ? '' : `<button class="kb-icon-btn kb-attach-remove" type="button" ${action}><i class="fas fa-xmark" aria-hidden="true"></i></button>`}
        </li>`;
    }

    function renderAttachments() {
        const items = savedAttachments.map(a => ({ key: a.id, name: a.fileName, kind: a.kind, size: a.byteSize, url: a.url, pending: false }))
            .concat(pendingFiles.map(p => ({ key: p.id, name: p.file.name || 'arquivo', kind: p.kind, size: p.file.size, url: p.previewUrl, pending: true })));
        $('kbAttachCount').textContent = items.length ? `(${items.length})` : '';
        $('kbAttachList').innerHTML = items.length
            ? items.map(attachmentItemHtml).join('')
            : viewingArchivedTask && attachmentsLoaded ? '<li class="kb-comments-empty">Sem anexos diretos.</li>' : '';
        $('kbAttachDrop').classList.toggle('is-full', items.length >= store.MAX_TASK_ATTACHMENTS);

        const task = editingTaskId ? store.findTask(editingTaskId) : null;
        const inComments = task && attachmentsLoaded ? Math.max(0, task.attachments - savedAttachments.length) : 0;
        const note = $('kbAttachNote');
        note.hidden = !inComments;
        note.textContent = inComments
            ? `Há mais ${inComments} arquivo${inComments > 1 ? 's' : ''} anexado${inComments > 1 ? 's' : ''} em comentários.`
            : '';
    }

    function resetPendingFiles() {
        pendingFiles.forEach(p => { if (p.previewUrl) URL.revokeObjectURL(p.previewUrl); });
        pendingFiles = [];
        pendingAttachmentReads = 0;
        savedAttachments = [];
        $('kbAttachCount').textContent = '';
        attachmentsLoaded = false;
        attachmentsRequestId += 1;
        $('kbAttachError').textContent = '';
        renderAttachments();
    }

    async function refreshTaskAttachments(taskId) {
        const requestId = ++attachmentsRequestId;
        try {
            const items = await store.listTaskAttachments(taskId);
            if (requestId !== attachmentsRequestId || editingTaskId !== taskId || !isOpen($('kbTaskModal'))) return;
            savedAttachments = items;
            attachmentsLoaded = true;
            renderAttachments();
            finishModalLoad();
        } catch (error) {
            if (requestId !== attachmentsRequestId) return;
            finishModalLoad();
            if (!attachmentsLoaded) $('kbAttachList').innerHTML = '';
            $('kbAttachError').textContent = error.message || 'Não foi possível carregar os anexos.';
        }
    }

    async function addPendingFiles(fileList) {
        const files = Array.from(fileList || []);
        if (!files.length || $('kbTaskSubmit').disabled) return;
        const version = taskFormVersion;
        pendingAttachmentReads++;
        if (!editingTaskId) $('kbCreateAttachments').open = true;
        const error = $('kbAttachError');
        error.textContent = '';
        const messages = [];
        try {
            for (const file of files) {
                if (savedAttachments.length + pendingFiles.length >= store.MAX_TASK_ATTACHMENTS) {
                    messages.push(`Limite de ${store.MAX_TASK_ATTACHMENTS} anexos por tarefa.`);
                    break;
                }
                try {
                    const info = await store.inspectAttachment(file);
                    if (version !== taskFormVersion) return;
                    const duplicate = pendingFiles.some(p => p.file.name === file.name && p.file.size === file.size && p.file.lastModified === file.lastModified);
                    if (duplicate) continue;
                    pendingFiles.push({
                        id: 'pending-' + (++pendingSeq), file, kind: info.kind,
                        previewUrl: info.kind === 'image' ? URL.createObjectURL(file) : ''
                    });
                } catch (inspectError) {
                    if (version !== taskFormVersion) return;
                    messages.push(inspectError.message);
                }
            }
            error.textContent = [...new Set(messages)].join(' ');
            renderAttachments();
        } finally {
            if (version === taskFormVersion) pendingAttachmentReads--;
        }
    }

    function bindAttachments() {
        const modal = $('kbTaskModal');
        const drop = $('kbAttachDrop');
        const input = $('kbAttachInput');
        const pick = () => input.click();

        $('kbAttachPick').addEventListener('click', pick);
        drop.addEventListener('click', pick);
        drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        input.addEventListener('change', () => { addPendingFiles(input.files); input.value = ''; });

        const hasFiles = e => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
        modal.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); drop.classList.add('is-over'); } });
        modal.addEventListener('dragleave', e => { if (!modal.contains(e.relatedTarget)) drop.classList.remove('is-over'); });
        modal.addEventListener('drop', e => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            drop.classList.remove('is-over');
            if (viewingArchivedTask) return;
            const target = e.target instanceof Element ? e.target : null;
            if (target && target.closest('#kbCommentForm') && !$('kbCommentForm').hidden) {
                const commentInput = $('kbCommentImages');
                commentInput.files = e.dataTransfer.files;
                commentInput.dispatchEvent(new Event('change'));
            } else {
                addPendingFiles(e.dataTransfer.files);
            }
        });

        modal.addEventListener('paste', e => {
            if (viewingArchivedTask) return;
            const target = e.target instanceof Element ? e.target : null;
            if (target && target.closest('#kbCommentForm')) return;
            const files = Array.from((e.clipboardData && e.clipboardData.files) || []);
            if (!files.length) return;
            e.preventDefault();
            addPendingFiles(files);
        });

        $('kbAttachList').addEventListener('click', async e => {
            if (viewingArchivedTask) return;
            const target = e.target instanceof Element ? e.target : null;
            if (!target) return;
            const pending = target.closest('[data-remove-pending]');
            if (pending) {
                const index = pendingFiles.findIndex(p => p.id === pending.dataset.removePending);
                if (index >= 0) {
                    const [removed] = pendingFiles.splice(index, 1);
                    if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
                }
                $('kbAttachError').textContent = '';
                renderAttachments();
                return;
            }
            const del = target.closest('[data-delete-attachment]');
            if (!del || del.disabled) return;
            const taskId = editingTaskId;
            if (!taskId || !window.confirm('Excluir este anexo?')) return;
            del.disabled = true;
            try {
                await store.deleteTaskAttachment(taskId, del.dataset.deleteAttachment);
                await refreshTaskAttachments(taskId);
                KanbanBoard.render();
                toast('Anexo excluído.');
            } catch (error) {
                console.error('[Kanban] Falha ao excluir anexo.', error);
                await refreshTaskAttachments(taskId);
                $('kbAttachError').textContent = error.message || 'Não foi possível excluir o anexo.';
            }
        });
    }

    let editingTaskId = null;
    let editBaseVersion = null;
    let formMutation = null;
    let viewingArchivedTask = false;
    let archiveReturnId = null;
    let selectedAssignees = [];
    let assigneesChanged = false;

    function renderTaskAssignees() {
        const selected = new Set(selectedAssignees.map(store.assigneeKey));
        const options = store.assigneeNames().filter(name => !selected.has(store.assigneeKey(name)));
        const select = $('kbTaskAssignee');
        fillOptions(select, [
            { value: '', label: options.length ? 'Adicionar responsável' : 'Todas as pessoas já foram adicionadas' },
            ...options.map(name => ({ value: name, label: name }))
        ], '');
        select.disabled = !options.length;
        const list = $('kbTaskAssignees');
        list.hidden = selectedAssignees.length === 0;
        list.innerHTML = selectedAssignees.map(name => `
            <li>${KanbanCard.avatarHtml(name, store.avatarForName(name))}
                <span>${esc(name)}</span>
                <button type="button" class="kb-icon-btn kb-chip-remove" data-remove-assignee="${esc(name)}" aria-label="Remover ${esc(name)}">
                    <span class="kb-chip-remove-icon" aria-hidden="true"></span>
                </button>
            </li>`).join('');
    }

    function isNoteColumn(columnId) {
        const col = store.findColumn(columnId);
        return !!(col && col.isPrivate);
    }

    function syncDueClear() {
        const hasDueDate = !!$('kbTaskDue').value;
        $('kbTaskDueClear').hidden = !hasDueDate;
        KanbanDeadlineReminder.show({ hasDueDate, privateNote: isNoteColumn($('kbTaskColumn').value) });
    }

    function applyNoteMode() {
        const column = store.findColumn($('kbTaskColumn').value);
        const note = !!column?.isPrivate;
        syncDueClear();
        $('kbTaskMetaFields').hidden = note;
        $('kbTaskModal').classList.toggle('is-note', note);
        const columnBadge = $('kbTaskColumnBadge');
        columnBadge.textContent = column?.title || '';
        columnBadge.hidden = !editingTaskId || !column;
        if (!editingTaskId) {
            $('kbTaskHeading').textContent = note ? 'Nova nota privada' : 'Criar nova tarefa';
            $('kbTaskIntro').textContent = note ? 'Só você vê esta nota.' : '';
            $('kbTaskIntro').hidden = !note;
            $('kbTaskSubmitLabel').textContent = note ? 'Criar nota' : 'Criar tarefa';
        }
    }

    function syncTaskCounts() {
        for (const id of ['kbTaskSummary', 'kbTaskDescription']) {
            const field = $(id);
            $(id + 'Count').textContent = `${field.value.length}/${field.maxLength}`;
        }
    }

    function renderTagOptions(selectedIds) {
        const tags = store.getData().tags;
        const box = $('kbTaskTags');
        if (!tags.length) {
            box.innerHTML = '<span class="kb-hint-inline">Nenhuma tag criada ainda. Use "Gerenciar tags" para criar.</span>';
            return;
        }
        box.innerHTML = tags.map(t => `
            <label class="kb-tag-option" style="--tone:${esc(t.color)}">
                <input type="checkbox" value="${esc(t.id)}"${selectedIds.includes(t.id) ? ' checked' : ''}>
                <span class="kb-tag"><i class="kb-tag-dot" aria-hidden="true"></i>${esc(t.name)}<i class="fas fa-check kb-task-tag-check" aria-hidden="true"></i></span>
            </label>`).join('');
    }

    let taskFormVersion = 0;
    let taskDraftBaseline = null;
    let discardTaskAction = null;
    let pendingAttachmentReads = 0;

    function taskFormValues() {
        return {
            summary: $('kbTaskSummary').value.trim(),
            description: $('kbTaskDescription').value.trim(),
            columnId: $('kbTaskColumn').value,
            sector: $('kbTaskSector').value,
            priority: $('kbTaskPriority').value,
            assignees: [...selectedAssignees],
            dueDate: $('kbTaskDue').value,
            tagIds: [...$('kbTaskTags').querySelectorAll('input:checked')].map(input => input.value)
        };
    }

    function taskDraftSnapshot() {
        const values = taskFormValues();
        values.tagIds.sort();
        return JSON.stringify({ ...values, reminder: KanbanDeadlineReminder.draft() });
    }

    function hasCommentDraft() {
        return !$('kbTaskComments').hidden && !$('kbCommentForm').hidden
            && !!($('kbCommentContent').value.trim() || $('kbCommentImages').files.length);
    }

    function hasTaskDraft() {
        return taskDraftBaseline !== null && !viewingArchivedTask &&
            (taskDraftSnapshot() !== taskDraftBaseline || pendingAttachmentReads > 0 || pendingFiles.length > 0 || hasCommentDraft());
    }

    function confirmTaskExit(action) {
        const dialog = $('kbTaskDiscardDialog');
        if (dialog.open || $('kbTaskSubmit').disabled || $('kbCommentSubmit').disabled) return;
        if (!hasTaskDraft()) { action(); return; }
        discardTaskAction = action;
        dialog.returnValue = '';
        dialog.showModal();
    }

    function requestTaskClose() {
        confirmTaskExit(() => closeModal($('kbTaskModal')));
    }

    function warnBeforeTaskNavigation(event) {
        if (!hasTaskDraft()) return;
        event.preventDefault();
        event.returnValue = true;
    }

    function renderArchivedTaskDetails(task) {
        $('kbArchivedTaskSummary').textContent = task.summary;
        $('kbArchivedTaskDescription').textContent = task.description || 'Sem descrição.';
        const col = store.findColumn(task.columnId);
        const dueDate = task.dueDate ? task.dueDate.split('-').reverse().join('/') : 'Sem prazo';
        const details = [['Coluna', col?.title || '—'], ['Prazo', dueDate]];
        if (!col?.isPrivate) {
            details.push(['Setor', task.sector || '—'], ['Prioridade', task.priority], ['Responsáveis', task.assignees.join(', ') || 'Sem responsável']);
        }
        const tags = KanbanCard.tagsHtml(task, store.getData().tags);
        $('kbArchivedTaskDetails').innerHTML = `<dl class="kb-archived-details-list">${details.map(([label, value]) =>
            `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${tags ? `<div class="kb-archive-tags">${tags}</div>` : ''}`;
    }

    function openTaskModal(opts) {
        if (isOpen($('kbTaskModal'))) {
            confirmTaskExit(() => {
                closeModal($('kbTaskModal'));
                showTaskModal(opts);
            });
            return;
        }
        showTaskModal(opts);
    }

    function showTaskModal(opts) {
        const options = opts || {};
        const data = store.getData();
        const task = options.taskId ? store.findTask(options.taskId) : null;
        if (options.taskId && !task) { toast('A tarefa não está mais disponível.'); return; }
        taskFormVersion++;
        editingTaskId = task ? task.id : null;
        editBaseVersion = task?.version ?? null;
        formMutation = null;
        selectedAssignees = [...(task?.assignees || [])];
        assigneesChanged = false;
        activeCommentTaskId = task ? task.id : null;
        viewingArchivedTask = store.isTaskArchived(task);
        archiveReturnId = options.fromArchive ? task?.id : null;
        $('kbTaskTextFields').hidden = viewingArchivedTask;
        $('kbTaskComments').hidden = !task;
        const createAttachments = $('kbCreateAttachments');
        createAttachments.open = false;
        createAttachments.hidden = !!task;
        (task ? $('kbTaskAttachmentsSlot') : createAttachments).append($('kbAttachments'));
        $('kbArchivedTaskContent').hidden = !viewingArchivedTask;
        const editor = $('kbTaskDetails');
        editor.hidden = viewingArchivedTask;
        editor.inert = viewingArchivedTask;
        $('kbArchivedTaskDetails').hidden = !viewingArchivedTask;
        $('kbTaskSubmit').hidden = viewingArchivedTask;
        $('kbAttachPick').hidden = viewingArchivedTask;
        $('kbAttachDrop').hidden = viewingArchivedTask;
        $('kbCommentForm').hidden = viewingArchivedTask;
        const backButton = $('kbTaskCancel');
        const returnSlot = $('kbTaskReturnSlot');
        const footer = $('kbTaskFooter');
        returnSlot.hidden = !archiveReturnId;
        footer.hidden = !!archiveReturnId;
        (archiveReturnId ? returnSlot : footer).prepend(backButton);
        backButton.textContent = archiveReturnId ? 'Voltar às arquivadas' : task ? 'Fechar' : 'Cancelar';
        if (viewingArchivedTask) renderArchivedTaskDetails(task);

        $('kbTaskForm').reset();
        resetPendingFiles();
        $('kbTaskError').textContent = '';
        $('kbCommentError').textContent = '';
        $('kbCommentContent').value = '';
        $('kbCommentImages').value = '';
        $('kbCommentImagesLabel').textContent = 'Selecionar arquivos';
        $('kbCommentImages').closest('.kb-comment-upload').classList.remove('has-files');
        const modalContent = $('kbTaskModal').querySelector('.kb-task-modal');
        modalContent.tabIndex = -1;
        try { window.getSelection().removeAllRanges(); } catch (e) {   }
        modalContent.classList.toggle('is-create', !task);
        modalContent.classList.toggle('is-archived-view', viewingArchivedTask);
        $('kbTaskHeading').textContent = task?.key || 'Criar nova tarefa';
        $('kbTaskIntro').textContent = viewingArchivedTask ? 'Tarefa arquivada' : '';
        $('kbTaskIntro').hidden = !viewingArchivedTask;
        $('kbCommentCount').textContent = '';
        $('kbTaskSubmitLabel').textContent = task ? 'Salvar alterações' : 'Criar tarefa';
        $('kbTaskSubmitIcon').className = task ? 'fas fa-check' : 'fas fa-plus';
        $('kbCommentList').innerHTML = task ? commentsSkeletonHtml() : '';
        $('kbCommentList').setAttribute('aria-busy', task ? 'true' : 'false');
        setModalLoading(task ? 2 : 0);
        $('kbAttachList').innerHTML = task ? attachmentsSkeletonHtml() : '';

        const sectors = KANBAN_SECTORS.slice();
        if (task && task.sector && !sectors.includes(task.sector)) sectors.push(task.sector);
        fillOptions($('kbTaskSector'), sectors.map(s => ({ value: s, label: s })));
        fillOptions($('kbTaskPriority'), KANBAN_PRIORITIES.map(p => ({ value: p, label: p })), 'Média');
        const archivedColumn = task && data.archivedColumns.find(c => c.id === task.columnId);
        const columns = archivedColumn ? [...data.columns, archivedColumn] : data.columns;
        fillOptions($('kbTaskColumn'), columns.map(c => ({ value: c.id, label: c.title })));

        let selectedTags = [];
        if (task) {
            $('kbTaskSummary').value = task.summary;
            $('kbTaskDescription').value = task.description;
            $('kbTaskSector').value = task.sector;
            $('kbTaskPriority').value = task.priority;
            $('kbTaskColumn').value = task.columnId;
            $('kbTaskDue').value = task.dueDate || '';
            selectedTags = task.tagIds;
        } else if (options.preset != null) {
            const group = KanbanBoard.getState().groupBy;
            if (group === 'status')   $('kbTaskColumn').value = options.preset;
            if (group === 'priority') $('kbTaskPriority').value = options.preset;
            if (group === 'assignee' && options.preset) selectedAssignees = [options.preset];
        }
        renderTaskAssignees();
        KanbanDeadlineReminder.load(task);
        applyNoteMode();
        syncTaskCounts();
        if (viewingArchivedTask) $('kbTaskTags').replaceChildren();
        else renderTagOptions(selectedTags);
        taskDraftBaseline = viewingArchivedTask ? null : taskDraftSnapshot();
        openModal($('kbTaskModal'));
        if (!viewingArchivedTask) window.addEventListener('beforeunload', warnBeforeTaskNavigation);
        modalContent.querySelectorAll('.kb-task-layout, .kb-task-main, .kb-task-properties').forEach(section => {
            section.scrollTop = 0;
        });
        if (task) { refreshTaskComments(task.id); refreshTaskAttachments(task.id); }
        const version = taskFormVersion;
        setTimeout(() => {
            if (version !== taskFormVersion || !isOpen($('kbTaskModal'))) return;
            if (options.focusAttachments) {
                $('kbAttachments').scrollIntoView({ block: 'center' });
                (viewingArchivedTask ? modalContent : $('kbAttachDrop')).focus({ preventScroll: true });
                return;
            }
            if (options.focusComments && !viewingArchivedTask) {
                const composer = $('kbCommentContent');
                composer.scrollIntoView({ block: 'center' });
                composer.focus({ preventScroll: true });
                return;
            }
            if (!task) { $('kbTaskSummary').focus(); return; }
            (archiveReturnId ? backButton : modalContent).focus({ preventScroll: true });
        }, 60);
    }

    function bindTaskModal() {
        KanbanDeadlineReminder.bind();
        $('kbTaskDiscardDialog').addEventListener('close', event => {
            const action = discardTaskAction;
            discardTaskAction = null;
            if (event.target.returnValue === 'discard') action?.();
        });
        $('kbTaskSummary').addEventListener('input', syncTaskCounts);
        $('kbTaskDescription').addEventListener('input', syncTaskCounts);
        $('kbTaskAssignee').addEventListener('change', event => {
            const name = event.target.value;
            if (!name || viewingArchivedTask) return;
            selectedAssignees = store.uniqueAssignees([...selectedAssignees, name]);
            assigneesChanged = true;
            renderTaskAssignees();
            if (event.target.disabled) $('kbTaskAssignees').lastElementChild?.querySelector('button').focus();
        });
        $('kbTaskAssignees').addEventListener('click', event => {
            const remove = event.target.closest('[data-remove-assignee]');
            if (!remove || viewingArchivedTask) return;
            selectedAssignees = selectedAssignees.filter(name => name !== remove.dataset.removeAssignee);
            assigneesChanged = true;
            renderTaskAssignees();
            $('kbTaskAssignee').focus();
        });
        $('kbCreateBtn').addEventListener('click', () => openTaskModal());
        $('kbTaskCancel').addEventListener('click', requestTaskClose);
        $('kbTaskClose').addEventListener('click', requestTaskClose);
        $('kbTaskModal').addEventListener('click', e => { if (e.target === $('kbTaskModal')) requestTaskClose(); });
        $('kbTaskColumn').addEventListener('change', applyNoteMode);
        const dueInput = $('kbTaskDue');
        if ('showPicker' in HTMLInputElement.prototype) {
            dueInput.classList.add('kb-date-open-all');
            dueInput.addEventListener('click', () => { try { dueInput.showPicker(); } catch (e) {   } });
        }
        $('kbTaskDue').addEventListener('input', syncDueClear);
        $('kbTaskDue').addEventListener('change', syncDueClear);
        $('kbTaskDueClear').addEventListener('click', () => { $('kbTaskDue').value = ''; syncDueClear(); $('kbTaskDue').focus(); });
        $('kbTaskManageTags').addEventListener('click', () => {
            if (!viewingArchivedTask) openTagsModal();
        });

        $('kbTaskForm').addEventListener('submit', async e => {
            e.preventDefault();
            const submit = $('kbTaskSubmit');
            if (submit.disabled || $('kbCommentSubmit').disabled || viewingArchivedTask) return;
            $('kbTaskError').textContent = '';
            if (pendingAttachmentReads) {
                $('kbTaskError').textContent = 'Aguarde a verificação dos anexos para salvar.';
                return;
            }
            const { assignees, ...values } = taskFormValues();
            const { summary, columnId } = values;
            if (!summary) { $('kbTaskError').textContent = 'Informe o título da tarefa.'; $('kbTaskSummary').focus(); return; }
            if (!columnId) { $('kbTaskError').textContent = 'Crie uma coluna antes de adicionar tarefas.'; return; }

            const note = isNoteColumn(columnId);
            const existing = editingTaskId ? store.findTask(editingTaskId) : null;
            const reminder = KanbanDeadlineReminder.read();
            if (!reminder) return;
            const fields = {
                ...values,
                sector: note ? (existing ? existing.sector : '') : values.sector,
                priority: note ? (existing ? existing.priority : 'Média') : values.priority,
                ...(!note && (!editingTaskId || assigneesChanged) ? { assignees } : {}),
                ...reminder
            };
            fields.baseVersion = editBaseVersion;
            const fingerprint = JSON.stringify(fields);
            if (formMutation && formMutation.fingerprint !== fingerprint && !editingTaskId) {
                $('kbTaskError').textContent = 'A criação anterior ainda não foi confirmada. Confira o quadro antes de iniciar outra tarefa.';
                return;
            }
            if (formMutation?.fingerprint !== fingerprint) formMutation = { fingerprint, id: crypto.randomUUID() };
            fields.mutationId = formMutation.id;
            const filesToUpload = pendingFiles.map(p => p.file);
            const formVersion = taskFormVersion;
            const layout = $('kbTaskModal').querySelector('.kb-task-layout');
            submit.disabled = true;
            layout.inert = true;
            try {
                const savedTask = editingTaskId
                    ? await KanbanBoard.editTask(editingTaskId, fields)
                    : await KanbanBoard.addTask(fields);
                if (!savedTask) {
                    if (formVersion === taskFormVersion) {
                        $('kbTaskError').textContent = 'Não foi possível salvar a tarefa. Revise os dados e tente novamente.';
                    }
                    return;
                }
                if (formVersion === taskFormVersion) {
                    editBaseVersion = savedTask.version;
                    formMutation = null;
                }
                if (formVersion !== taskFormVersion) return;
                editingTaskId = savedTask.id;
                assigneesChanged = false;
                if (filesToUpload.length) {
                    $('kbTaskError').textContent = 'Enviando anexos…';
                    activeCommentTaskId = savedTask.id;
                    const uploaded = await KanbanBoard.uploadAttachments(savedTask.id, filesToUpload, index => {
                        if (formVersion !== taskFormVersion) return;
                        $('kbTaskError').textContent = 'Enviando ' + (index + 1) + ' de ' + filesToUpload.length + ' · ' + filesToUpload[index].name;
                    });
                    if (formVersion !== taskFormVersion) return;
                    pendingFiles.splice(0, uploaded).forEach(file => {
                        if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
                    });
                    await refreshTaskAttachments(savedTask.id);
                    if (formVersion !== taskFormVersion) return;
                    if (pendingFiles.length) {
                        $('kbTaskError').textContent = 'Tarefa salva. Falha em ' + pendingFiles[0].file.name + '. Pendentes: ' + pendingFiles.length + '. Salve novamente para reenviar.';
                        submit.textContent = 'Salvar e tentar novamente';
                        return;
                    }
                    $('kbTaskError').textContent = '';
                }
                if (hasCommentDraft()) taskDraftBaseline = taskDraftSnapshot();
                else closeModal($('kbTaskModal'));
            } catch (error) {
                if (formVersion !== taskFormVersion) return;
                const message = $('kbTaskError');
                message.textContent = error.message || 'Não foi possível salvar a tarefa.';
                if (error.conflict) {
                    formMutation = null;
                    const remote = store.findTask(editingTaskId);
                    if (!remote) return;
                    const compare = document.createElement('details');
                    const summary = document.createElement('summary');
                    summary.textContent = 'Comparar com a versão atual do quadro';
                    const content = document.createElement('p');
                    content.style.whiteSpace = 'pre-wrap';
                    content.textContent = [remote.summary, remote.description, remote.priority, remote.dueDate,
                        store.findColumn(remote.columnId)?.title, remote.assignees.join(', '),
                        store.getData().tags.filter(tag => remote.tagIds.includes(tag.id)).map(tag => tag.name).join(', '),
                        remote.reminderEnabled ? remote.reminderRecipients.join(', ') + ' · ' + remote.reminderHours + ' h' : 'Sem alerta'
                    ].filter(Boolean).join('\n');
                    const review = document.createElement('button');
                    review.type = 'button';
                    review.className = 'btn-cancel';
                    review.textContent = 'Revisei e quero salvar meu rascunho sobre esta versão';
                    review.onclick = () => {
                        editBaseVersion = remote.version;
                        message.textContent = 'Confira os campos e clique em salvar para confirmar.';
                    };
                    compare.append(summary, content, review);
                    message.append(compare);
                }
            } finally {
                submit.disabled = false;
                layout.inert = false;
            }
        });
    }

    let tagListSortable = null;
    function renderTagsList() {
        const tags = store.getData().tags;
        if (tagListSortable) {
            tagListSortable.destroy();
            tagListSortable = null;
        }
        $('kbTagsList').innerHTML = tags.length ? tags.map(t => `
            <div class="kb-tag-row" data-tag="${esc(t.id)}">
                <button class="kb-tag-order-handle" type="button" aria-label="Arrastar para reordenar ${esc(t.name)}" title="Arraste para reordenar"><i class="fas fa-grip-vertical" aria-hidden="true"></i></button>
                <input type="color" class="kb-color" value="${esc(t.color.toLowerCase())}" aria-label="Cor da tag ${esc(t.name)}">
                <input type="text" class="kb-input" value="${esc(t.name)}" maxlength="30" aria-label="Nome da tag" data-orig="${esc(t.name)}">
                <button class="kb-icon-btn kb-icon-btn--danger" type="button" data-del-tag aria-label="Excluir tag ${esc(t.name)}" title="Excluir tag"><i class="fas fa-trash" aria-hidden="true"></i></button>
            </div>`).join('') : '<p class="kb-hint-inline">Nenhuma tag criada ainda.</p>';
        if (tags.length && typeof Sortable !== 'undefined') {
            tagListSortable = Sortable.create($('kbTagsList'), {
                animation: 150,
                draggable: '.kb-tag-row',
                handle: '.kb-tag-order-handle',
                onEnd: async () => {
                    const ids = [...$('kbTagsList').querySelectorAll('.kb-tag-row')].map(row => row.dataset.tag);
                    const saved = await KanbanBoard.reorderTags(ids);
                    if (saved !== true) renderTagsList();
                }
            });
        }
    }

    function openTagsModal() {
        renderTagsList();
        $('kbTagForm').reset();
        $('kbTagColor').value = '#17a35f';
        openModal($('kbTagsModal'));
    }

    function bindTagsModal() {
        $('kbTagsBtn').addEventListener('click', openTagsModal);
        $('kbTagsClose').addEventListener('click', () => closeModal($('kbTagsModal')));
        $('kbTagsModal').addEventListener('click', e => { if (e.target === $('kbTagsModal')) closeModal($('kbTagsModal')); });

        $('kbTagForm').addEventListener('submit', async e => {
            e.preventDefault();
            const name = $('kbTagName').value.trim();
            if (!name) { $('kbTagName').focus(); return; }
            await KanbanBoard.addTag(name, $('kbTagColor').value);
            $('kbTagName').value = '';
            renderTagsList();
            $('kbTagName').focus();
        });

        $('kbTagsList').addEventListener('change', e => {
            const row = e.target.closest('.kb-tag-row');
            if (!row) return;
            const id = row.dataset.tag;
            if (e.target.classList.contains('kb-color')) {
                KanbanBoard.editTag(id, { color: e.target.value });
            } else if (e.target.type === 'text') {
                const name = e.target.value.trim();
                if (!name) { e.target.value = e.target.dataset.orig; return; }
                e.target.dataset.orig = name;
                KanbanBoard.editTag(id, { name });
            }
        });

        $('kbTagsList').addEventListener('click', async e => {
            const del = e.target.closest('[data-del-tag]');
            if (!del) return;
            const row = del.closest('.kb-tag-row');
            const tag = store.findTag(row.dataset.tag);
            if (!tag) return;
            const used = store.getData().tasks.filter(t => t.tagIds.includes(tag.id)).length;
            const msg = used
                ? `Excluir a tag "${tag.name}"? Ela será removida de ${used} tarefa${used > 1 ? 's' : ''}.`
                : `Excluir a tag "${tag.name}"?`;
            if (!window.confirm(msg)) return;
            await KanbanBoard.removeTag(tag.id);
            renderTagsList();
        });
    }

    function updateArchiveCount() {
        const count = store.archivedTasks().length + store.getData().archivedColumns.length;
        const badge = $('kbArchiveCount');
        badge.textContent = count;
        badge.hidden = count === 0;
    }

    function archiveTaskItem(task, grouped) {
        const column = store.findColumn(task.columnId);
        return `
            <li class="kb-archive-item">
                <div class="kb-archive-main">
                    <div class="kb-archive-top"><span class="kb-card-key">${esc(task.key)}</span>
                        ${column?.isPrivate ? '' : `<span class="kb-priority kb-priority--${KanbanCard.slug(task.priority)}">${esc(task.priority)}</span>`}</div>
                    <strong class="kb-archive-summary">${esc(task.summary)}</strong>
                    <div class="kb-archive-meta">
                        ${!grouped && column ? `<span>${esc(column.title)}</span>` : ''}
                        ${task.comments ? `<span><i class="far fa-comment" aria-hidden="true"></i> ${task.comments} comentário${task.comments === 1 ? '' : 's'}</span>` : ''}
                        ${task.attachments ? `<span><i class="fas fa-paperclip" aria-hidden="true"></i> ${task.attachments} anexo${task.attachments === 1 ? '' : 's'}</span>` : ''}
                    </div>
                </div>
                <div class="kb-archive-actions">
                    <button class="kb-btn" type="button" data-view-archived="${esc(task.id)}" aria-label="Ver tarefa ${esc(task.key)}"><i class="far fa-eye" aria-hidden="true"></i> Ver tarefa</button>
                    ${grouped ? '' : `<button class="kb-btn" type="button" data-restore="${esc(task.id)}"><i class="fas fa-rotate-left" aria-hidden="true"></i> Restaurar</button>`}
                </div>
            </li>`;
    }

    function renderArchiveList() {
        const list = $('kbArchiveList');
        const byKey = (a, b) => a.key.localeCompare(b.key, 'pt-BR', { numeric: true });
        const archived = store.archivedTasks().sort(byKey);
        const archivedCols = store.getData().archivedColumns;
        const expanded = new Set(Array.from(list.querySelectorAll('details[open]'), details => details.dataset.archiveColumn));
        if (!archived.length && !archivedCols.length) {
            list.innerHTML = '<li class="kb-archive-empty"><i class="fas fa-box-open" aria-hidden="true"></i>Nada arquivado.</li>';
            return;
        }
        const columnItems = archivedCols.map(c => {
            const tasks = store.archivedColumnTasks(c.id).sort(byKey);
            return `
                <li class="kb-archive-group">
                    <details data-archive-column="${esc(c.id)}"${expanded.has(c.id) ? ' open' : ''}>
                        <summary>
                            <strong class="kb-archive-summary">${esc(c.title)}</strong>
                            <span class="kb-archive-meta">${tasks.length} tarefa${tasks.length === 1 ? '' : 's'} · Só você vê</span>
                        </summary>
                        ${tasks.length ? `<ul class="kb-archive-group-list">${tasks.map(task => archiveTaskItem(task, true)).join('')}</ul>`
                            : '<p class="kb-archive-meta">Nenhuma tarefa nesta coluna.</p>'}
                    </details>
                    <button class="kb-btn" type="button" data-restore-column="${esc(c.id)}"><i class="fas fa-rotate-left" aria-hidden="true"></i> Restaurar coluna</button>
                </li>`;
        }).join('');
        list.innerHTML = columnItems + archived.map(task => archiveTaskItem(task, false)).join('');
    }

    function openArchiveModal() {
        renderArchiveList();
        openModal($('kbArchiveModal'));
        $('kbArchiveClose').focus();
        if (location.hash === '#arquivadas') history.replaceState(null, '', location.pathname + location.search);
    }

    function bindArchiveModal() {
        $('kbArchiveBtn').addEventListener('click', openArchiveModal);
        $('kbArchiveClose').addEventListener('click', () => closeModal($('kbArchiveModal')));
        $('kbArchiveModal').addEventListener('click', e => { if (e.target === $('kbArchiveModal')) closeModal($('kbArchiveModal')); });
        $('kbArchiveList').addEventListener('click', async e => {
            const viewButton = e.target.closest('[data-view-archived]');
            if (viewButton) {
                const task = store.findTask(viewButton.dataset.viewArchived);
                if (!store.isTaskArchived(task)) { renderArchiveList(); toast('A tarefa não está mais arquivada.'); return; }
                closeModal($('kbArchiveModal'));
                openTaskModal({ taskId: task.id, fromArchive: true });
                return;
            }
            const colBtn = e.target.closest('[data-restore-column]');
            if (colBtn) {
                colBtn.disabled = true;
                await KanbanBoard.restoreColumn(colBtn.dataset.restoreColumn);
                renderArchiveList();
                return;
            }
            const btn = e.target.closest('[data-restore]');
            if (!btn) return;
            btn.disabled = true;
            await KanbanBoard.restoreTask(btn.dataset.restore);
            renderArchiveList();
        });
        window.addEventListener('hashchange', () => { if (location.hash === '#arquivadas' && boardReady) openArchiveModal(); });
    }

    function refreshFilterOptions() {
        const tasks = store.getData().tasks;
        const sectors = new Set(KANBAN_SECTORS);
        tasks.forEach(t => { if (t.sector) sectors.add(t.sector); });
        [['kbFilterAssignee', store.assigneeNames(), 'Todos'],
         ['kbFilterSector', [...sectors], 'Todos']].forEach(([id, values, all]) => {
            const select = $(id);
            const current = select.value;
            fillSelect(select, values, all);
            select.value = values.includes(current) ? current : 'all';
        });
    }

    function bindBoardEvents() {
        const board = $('kbBoard');
        board.addEventListener('click', e => {
            const add = e.target.closest('[data-add]');
            if (add) { openTaskModal({ preset: add.dataset.add }); return; }
            const attachments = e.target.closest('[data-card-attachments]');
            if (attachments) { openTaskModal({ taskId: attachments.dataset.cardAttachments, focusAttachments: true }); return; }
            const comments = e.target.closest('[data-card-comments]');
            if (comments) { openComments(comments.dataset.cardComments); return; }
            const cardMenu = e.target.closest('[data-card-menu]');
            if (cardMenu) { e.stopPropagation(); openCardMenu(cardMenu); return; }
            const colMenu = e.target.closest('[data-col-menu]');
            if (colMenu) { e.stopPropagation(); openColumnMenu(colMenu); return; }
            if (e.target.closest('[data-add-column]')) showAddColumnForm();
            const card = e.target.closest('.kb-card');
            if (card && !e.target.closest('button')) openTaskModal({ taskId: card.dataset.id });
        });
        board.addEventListener('dblclick', e => {
            const title = e.target.closest('[data-rename-col]');
            if (title) { startRename(title); return; }
        });
        window.addEventListener('resize', closeMenu);
        window.addEventListener('scroll', closeMenu, true);
    }

    let boardReady = false;

    function onDataRendered() {
        updateArchiveCount();
        if (isOpen($('kbArchiveModal'))) renderArchiveList();
        const tagsList = $('kbTagsList');
        if (isOpen($('kbTagsModal')) && !tagsList.contains(document.activeElement)) renderTagsList();
    }

    function onRemoteChange() {
        refreshFilterOptions();
        if (!editingTaskId || !isOpen($('kbTaskModal'))) return;
        const task = store.findTask(editingTaskId);
        if (!task) {
            if (isOpen($('kbImageLightbox'))) closeModal($('kbImageLightbox'));
            closeModal($('kbTaskModal'));
            toast('A tarefa não está mais disponível.');
            return;
        }
        if (!viewingArchivedTask && store.isTaskArchived(task)) {
            if (isOpen($('kbTagsModal'))) closeModal($('kbTagsModal'));
            closeModal($('kbTaskModal'));
            showTaskModal({ taskId: task.id });
            return;
        }
        if (viewingArchivedTask) renderArchivedTaskDetails(task);
        refreshTaskComments(task.id);
        if (attachmentsLoaded) refreshTaskAttachments(task.id);
    }

    document.addEventListener('click', event => {
        const link = event.target.closest('[data-link-time]');
        const expired = link && Date.now() - Number(link.dataset.linkTime) > 3300000;
        if (expired) { event.preventDefault(); toast('Renovando o link. Abra o arquivo novamente.'); }
        if ((expired || event.target.closest('[data-retry-media]')) && (editingTaskId || activeCommentTaskId)) {
            refreshTaskComments(editingTaskId || activeCommentTaskId);
            refreshTaskAttachments(editingTaskId || activeCommentTaskId);
        }
    });

    document.addEventListener('error', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement) || !img.closest('#kbTaskModal') || img.src.startsWith('blob:')) return;
        const button = img.closest('[data-comment-image]');
        if(!button) return;
        button.removeAttribute('data-comment-image');
        button.dataset.retryMedia = '';
        button.setAttribute('aria-label', 'Recarregar anexo');
        button.textContent = 'Recarregar';
    }, true);

    function onBoardReady() {
        boardReady = true;
        $('kbArchiveBtn').disabled = false;
        refreshFilterOptions();
        updateArchiveCount();
        if (location.hash === '#arquivadas') openArchiveModal();
        openLinkedTask();
    }

    function openLinkedTask() {
        const link = /^#t-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(location.hash);
        if (!boardReady || !link) return;
        const task = store.findTask(link[1].toLowerCase());
        if (task && (task.columnId == null || store.findColumn(task.columnId))) {
            openTaskModal({ taskId: task.id });
        } else {
            toast('Tarefa indisponível no quadro.');
        }
        history.replaceState(history.state, '', location.pathname + location.search);
    }

    let profileAvatarSaving = false;

    function setProfileAvatarControls(disabled) {
        $('profileAvatarGallery').disabled = disabled;
        $('profilePhotoPick').disabled = disabled;
        $('profilePhotoRemove').disabled = disabled;
    }

    function syncProfilePhoto(profile) {
        const preview = $('profilePhotoPreview');
        const headerAvatar = $('profileButtonAvatar');
        if (!preview) return;
        const avatarUrl = profile?.avatar_url || '';
        const avatar = KanbanCard.avatarHtml(profile?.username, avatarUrl);
        preview.innerHTML = avatar;
        const profilePhoto = /^https?:\/\//i.test(avatarUrl);
        preview.setAttribute('aria-label', KanbanAvatars.find(avatarUrl)?.label || (profilePhoto ? 'Foto de perfil' : 'Avatar padrão'));
        $('profilePhotoRemove').hidden = !avatarUrl;
        if (headerAvatar) headerAvatar.innerHTML = avatar;
        $('profileAvatarOptions').querySelectorAll('[data-avatar-preset]').forEach(option => {
            option.setAttribute('aria-pressed', String(option.dataset.avatarPreset === avatarUrl));
        });
    }

    async function openProfileModal() {
        const user = typeof currentAuthUser !== 'undefined' ? currentAuthUser : null;
        if (!user) { toast('Entre novamente para editar seu username.'); return; }
        const input = $('profileUsername');
        const submit = $('profileSubmit');
        $('profileError').textContent = '';
        input.value = '';
        input.disabled = true;
        submit.disabled = true;
        setProfileAvatarControls(true);
        let loaded = false;
        submit.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Carregando...';
        openModal($('profileModal'));
        try {
            const profile = await store.getProfile(user.id);
            if (!isOpen($('profileModal'))) return;
            if (!profile) throw new Error('Seu perfil não foi encontrado. Contate o administrador do sistema.');
            input.value = profile.username;
            $('profileButtonLabel').textContent = profile.username;
            syncProfilePhoto(profile);
            loaded = true;
        } catch (error) {
            if (!isOpen($('profileModal'))) return;
            $('profileError').textContent = error.message || 'Não foi possível carregar seu perfil.';
            console.error('[Kanban] Falha ao carregar perfil.', error);
        } finally {
            input.disabled = false;
            submit.disabled = false;
            setProfileAvatarControls(profileAvatarSaving || !loaded);
            submit.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> Salvar username';
            if (isOpen($('profileModal'))) input.focus();
        }
    }

    async function saveProfileAvatar(save, successMessage) {
        if (profileAvatarSaving) return;
        const focusTarget = document.activeElement;
        profileAvatarSaving = true;
        setProfileAvatarControls(true);
        $('profileError').textContent = '';
        try {
            const profile = await save();
            syncProfilePhoto(profile);
            KanbanBoard.render();
            if (activeCommentTaskId && isOpen($('kbTaskModal'))) refreshTaskComments(activeCommentTaskId);
            toast(successMessage);
        } catch (error) {
            $('profileError').textContent = error.message || 'Não foi possível atualizar seu avatar.';
        } finally {
            profileAvatarSaving = false;
            setProfileAvatarControls(false);
            if (isOpen($('profileModal')) && $('profileModal').contains(focusTarget)
                && (document.activeElement === document.body || document.activeElement === focusTarget)) {
                (focusTarget.hidden ? $('profilePhotoPick') : focusTarget).focus({ preventScroll: true });
            }
        }
    }

    function bindProfileModal() {
        const avatarOptions = $('profileAvatarOptions');
        avatarOptions.innerHTML = KanbanAvatars.options.map(option => `
            <button type="button" class="kb-avatar-option" data-avatar-preset="${esc(option.value)}"
                aria-label="${esc(option.label)}" aria-pressed="false">
                ${KanbanCard.avatarHtml(option.label, option.value)}
            </button>`).join('');
        avatarOptions.addEventListener('click', event => {
            const option = event.target.closest('[data-avatar-preset]');
            if (option && option.getAttribute('aria-pressed') !== 'true') {
                saveProfileAvatar(() => store.setAvatarPreset(option.dataset.avatarPreset), 'Avatar de perfil atualizado.');
            }
        });
        $('profileBtn').addEventListener('click', openProfileModal);
        $('profileCancel').addEventListener('click', () => closeModal($('profileModal')));
        $('profilePhotoPick').addEventListener('click', () => $('profilePhotoInput').click());
        $('profilePhotoInput').addEventListener('change', event => {
            const file = event.target.files && event.target.files[0];
            event.target.value = '';
            if (file) saveProfileAvatar(() => store.uploadAvatar(file), 'Foto de perfil atualizada.');
        });
        $('profilePhotoRemove').addEventListener('click', () => {
            saveProfileAvatar(store.removeAvatar, 'Avatar de perfil removido.');
        });
        $('profileModal').addEventListener('click', event => {
            if (event.target === $('profileModal')) closeModal($('profileModal'));
        });
        $('profileForm').addEventListener('submit', async event => {
            event.preventDefault();
            const input = $('profileUsername');
            const submit = $('profileSubmit');
            $('profileError').textContent = '';
            submit.disabled = true;
            submit.innerHTML = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Salvando...';
            try {
                const profile = await store.updateUsername(input.value);
                input.value = profile.username;
                $('profileButtonLabel').textContent = profile.username;
                closeModal($('profileModal'));
                if (activeCommentTaskId && isOpen($('kbTaskModal'))) await refreshTaskComments(activeCommentTaskId);
                toast('Username atualizado.');
            } catch (error) {
                $('profileError').textContent = error.message || 'Não foi possível atualizar o username.';
                input.focus();
            } finally {
                submit.disabled = false;
                submit.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> Salvar username';
            }
        });
    }

    async function syncProfileButton(user) {
        if (!user) {
            $('profileButtonLabel').textContent = 'Perfil';
            return;
        }
        try {
            const profile = await store.getProfile(user.id);
            if (profile) {
                $('profileButtonLabel').textContent = profile.username;
                syncProfilePhoto(profile);
            }
        } catch (error) {
            console.warn('[Kanban] Não foi possível carregar o username do perfil.', error);
        }
    }

    const MOBILE_QUERY = '(max-width: 1100px)';
    function relocateHeaderActions() {
        const actions = $('topbarActions');
        const slot = $('sidebarMobileActions');
        const topbar = document.querySelector('.topbar');
        if (!actions || !slot || !topbar) return;
        if (window.matchMedia(MOBILE_QUERY).matches) {
            if (actions.parentElement !== slot) slot.appendChild(actions);
            slot.classList.add('filled');
        } else {
            if (actions.parentElement !== topbar) topbar.appendChild(actions);
            slot.classList.remove('filled');
        }
    }

    function openLogoutConfirmModal() {
        $('logoutAllDevices').checked = false;
        $('logoutConfirmModal').classList.add('open');
    }
    function closeLogoutConfirmModal() { $('logoutConfirmModal').classList.remove('open'); }

    function bindAuthUi() {
        $('logoutBtn').addEventListener('click', openLogoutConfirmModal);
        $('logoutCancelBtn').addEventListener('click', closeLogoutConfirmModal);
        $('logoutConfirmModal').addEventListener('click', e => { if (e.target === $('logoutConfirmModal')) closeLogoutConfirmModal(); });
        $('logoutConfirmBtn').addEventListener('click', async () => {
            const btn = $('logoutConfirmBtn');
            if (btn.disabled) return;
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saindo...';
            closeLogoutConfirmModal();
            await signOutUser($('logoutAllDevices').checked);
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-right-from-bracket"></i> Sair';
        });
    }

    let boardStarted = false;
    function startBoardOnce() {
        if (boardStarted) return;
        boardStarted = true;
        KanbanBoard.init($('kbBoard'));
        syncFilterButton();
        syncGroupMenu();
    }

    function init() {
        applyTheme(readPrefs().theme === 'dark' ? 'dark' : 'light');
        $('themeToggleBtn').addEventListener('click', toggleTheme);

        relocateHeaderActions();
        const mq = window.matchMedia(MOBILE_QUERY);
        if (mq.addEventListener) mq.addEventListener('change', relocateHeaderActions);
        else window.addEventListener('resize', relocateHeaderActions);

        bindToolbar();
        bindTaskModal();
        bindCommentsModal();
        bindAvatarProtection();
        bindAttachments();
        bindTaskDelete();
        bindTagsModal();
        bindArchiveModal();
        window.addEventListener('hashchange', openLinkedTask);
        bindColumnDelete();
        bindColumnArchive();
        KanbanSelect.enhanceAll();
        bindBoardEvents();
        bindAuthUi();
        bindProfileModal();
        if (typeof initGlobalTooltip === 'function') initGlobalTooltip();

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape' || $('kbTaskDiscardDialog').open) return;
            closePopovers();
            closeMenu();
            const topFirst = ['kbImageLightbox', 'kbTagsModal', 'kbColDeleteModal', 'kbColArchiveModal', 'kbTaskDeleteModal', 'kbArchiveModal', 'profileModal', 'kbTaskModal'];
            const top = topFirst.find(id => isOpen($(id)));
            if (top === 'kbTaskModal') requestTaskClose();
            else if (top) closeModal($(top));
            else closeLogoutConfirmModal();
        });

        (async function gate() {
            initAuthListener();
            const session = await getCurrentSession();
            if (session) {
                unlockDashboard(session.user);
                syncProfileButton(session.user);
            } else {
                $('profileButtonLabel').textContent = 'Perfil';
                lockDashboardForAuth();
            }
        })();
    }

    return { init, toast, startBoardOnce, onDataRendered, onRemoteChange, onBoardReady };
})();

function startDashboardOnce() { KanbanPage.startBoardOnce(); }

KanbanPage.init();
