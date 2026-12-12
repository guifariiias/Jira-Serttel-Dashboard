// Central de avisos compartilhada pelo dashboard e pelo Kanban.
const KanbanNotifications = (function () {
    'use strict';

    const TABLE = 'kanban_task_notifications';
    const TIME_FORMAT = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    let userId, channel, refreshTimer, fallbackTimer, button, panel, badge, heading, list, status, markAll, clearAll;
    let requestId = 0;
    let batchPending = false;

    function positionPanel() {
        if (panel.hidden) return;
        const anchor = button.getBoundingClientRect();
        if (!anchor.width || !anchor.height) {
            close();
            return;
        }
        panel.style.left = `${Math.max(8, Math.min(anchor.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8))}px`;
        panel.style.top = `${Math.max(8, Math.min(anchor.bottom + 8, innerHeight - panel.offsetHeight - 8))}px`;
    }

    function close(focus = false) {
        if (!panel || panel.hidden) return;
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        if (focus) button.focus();
    }

    function setBadge(count) {
        badge.hidden = !count;
        badge.textContent = count > 99 ? '99+' : String(count);
        const unreadLabel = count === 1 ? '1 não lida' : `${count} não lidas`;
        button.setAttribute('aria-label', count ? `Notificações (${unreadLabel})` : 'Notificações');
        syncActions();
        if (typeof SerttelSidebar !== 'undefined') SerttelSidebar.setBadge('kanban', count);
    }

    function syncActions() {
        markAll.disabled = batchPending || badge.hidden;
        clearAll.disabled = batchPending || list.childElementCount === 0;
    }

    function render(rows) {
        const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.notificationId : null;
        const board = document.body.classList.contains('page-kanban') ? location.pathname + location.search : 'tarefas.html';
        const fragment = document.createDocumentFragment();
        for (const row of rows) {
            const task = row.kanban_tasks;
            const item = document.createElement('li');
            const link = document.createElement('a');
            link.className = 'kanban-notification-item';
            link.classList.toggle('is-unread', !row.viewed_at);
            link.href = `${board}#t-${row.task_id}`;
            link.dataset.notificationId = row.id;
            link.dataset.unread = String(!row.viewed_at);
            const label = document.createElement('span');
            label.className = 'kanban-notification-kind';
            const labelText = row.kind === 'deadline' ? `Prazo em ${row.due_date.split('-').reverse().join('/')}` : 'Tarefa atribuída';
            label.textContent = labelText;
            if (!row.viewed_at) {
                const unread = document.createElement('span');
                unread.className = 'sr-only';
                unread.textContent = ' · Não lida';
                label.append(unread);
            }
            const title = document.createElement('strong');
            title.textContent = `${task.task_key} · ${task.title}`;
            const time = document.createElement('time');
            time.dateTime = row.created_at;
            time.textContent = TIME_FORMAT.format(new Date(row.created_at));
            link.append(label, title, time);
            item.append(link);
            fragment.append(item);
        }
        list.replaceChildren(fragment);
        syncActions();
        if (focusedId) {
            const focusedLink = Array.from(list.querySelectorAll('a')).find(link => link.dataset.notificationId === focusedId);
            (focusedLink || heading).focus({ preventScroll: true });
        }
    }

    async function refresh() {
        if (!userId) return;
        const current = ++requestId;
        const includeList = !panel.hidden;
        const client = getSupabaseClient();
        try {
            const requests = [client.from(TABLE).select('id, kanban_tasks!inner(id)', { count: 'exact', head: true })
                .eq('user_id', userId).is('dismissed_at', null).is('viewed_at', null)];
            if (includeList) {
                requests.push(client.from(TABLE)
                    .select('id, task_id, kind, due_date, created_at, viewed_at, kanban_tasks!inner(task_key, title)')
                    .eq('user_id', userId).is('dismissed_at', null)
                    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(30));
            }
            const [unread, recent] = await Promise.all(requests);
            if (current !== requestId) return;
            if (unread.error) throw unread.error;
            setBadge(unread.count || 0);
            if (!panel.hidden && recent) {
                if (recent.error) throw recent.error;
                render(recent.data);
                status.textContent = recent.data.length ? '' : 'Nenhuma notificação.';
                positionPanel();
            }
        } catch (error) {
            if (current !== requestId) return;
            console.warn('[Kanban] Falha ao consultar notificações.', error);
            if (!panel.hidden) {
                status.textContent = 'Não foi possível carregar as notificações. Feche e abra o painel para tentar novamente.';
                positionPanel();
            }
        }
    }

    function scheduleRefresh() {
        if (!userId || document.hidden) return;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 160);
    }

    async function updateNotices(values, id) {
        const update = getSupabaseClient().from(TABLE)
            .update(values)
            .eq('user_id', userId).is('dismissed_at', null);
        if (values.viewed_at) update.is('viewed_at', null);
        if (id) update.eq('id', id);
        const { error } = await update.abortSignal(AbortSignal.timeout(2500));
        if (error) throw error;
    }

    async function runBatch(field, errorMessage) {
        if (batchPending) return;
        batchPending = true;
        syncActions();
        try {
            await updateNotices({ [field]: new Date().toISOString() });
            await refresh();
        } catch (error) {
            console.warn('[Kanban] Falha ao atualizar notificações.', error);
            status.textContent = errorMessage;
        } finally {
            batchPending = false;
            syncActions();
        }
    }

    function bind() {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-header btn-header-ghost kanban-notifications-toggle';
        button.setAttribute('aria-controls', 'kanbanNotificationPanel');
        button.setAttribute('aria-expanded', 'false');
        button.innerHTML = '<span class="kanban-notification-glyph" aria-hidden="true"><i class="fas fa-bell"></i><span class="kanban-notification-count" hidden></span></span><span class="btn-header-label">Notificações</span>';
        badge = button.querySelector('.kanban-notification-count');
        document.getElementById('themeToggleBtn').after(button);

        panel = document.createElement('section');
        panel.id = 'kanbanNotificationPanel';
        panel.className = 'kanban-notification-panel';
        panel.hidden = true;
        panel.setAttribute('aria-labelledby', 'kanbanNotificationHeading');
        panel.innerHTML = `<div class="kanban-notification-header">
            <h2 id="kanbanNotificationHeading" tabindex="-1">Notificações</h2>
            <button type="button" class="btn-header btn-header-ghost kanban-notification-close" aria-label="Fechar notificações"><i class="fas fa-xmark" aria-hidden="true"></i></button>
        </div>
        <div class="kanban-notification-actions">
            <button type="button" class="kanban-notification-mark" aria-label="Marcar todas como lidas" disabled><i class="fas fa-check-double" aria-hidden="true"></i> Ler todas</button>
            <button type="button" class="kanban-notification-clear" aria-label="Apagar todas as notificações" disabled><i class="fas fa-trash" aria-hidden="true"></i> Apagar todas</button>
        </div>
        <p class="kanban-notification-status" role="status"></p>
        <ul class="kanban-notification-list"></ul>`;
        document.body.append(panel);
        heading = panel.querySelector('h2');
        list = panel.querySelector('ul');
        status = panel.querySelector('[role="status"]');
        markAll = panel.querySelector('.kanban-notification-mark');
        clearAll = panel.querySelector('.kanban-notification-clear');
        setBadge(0);

        button.addEventListener('click', () => {
            if (!panel.hidden) return close();
            panel.hidden = false;
            button.setAttribute('aria-expanded', 'true');
            status.textContent = 'Carregando notificações…';
            positionPanel();
            heading.focus({ preventScroll: true });
            refresh();
        });
        panel.querySelector('.kanban-notification-close').addEventListener('click', () => close(true));
        markAll.addEventListener('click', () => runBatch('viewed_at', 'Não foi possível marcar como lidas. Tente novamente.'));
        clearAll.addEventListener('click', () => {
            if (window.confirm('Apagar todas as suas notificações?')) {
                runBatch('dismissed_at', 'Não foi possível apagar as notificações. Tente novamente.');
            }
        });
        list.addEventListener('click', async event => {
            const link = event.target.closest('a[data-notification-id]');
            if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            if (link.dataset.unread !== 'true') { close(); return; }
            event.preventDefault();
            if (link.getAttribute('aria-busy') === 'true') return;
            link.setAttribute('aria-busy', 'true');
            const href = link.href;
            try { await updateNotices({ viewed_at: new Date().toISOString() }, link.dataset.notificationId); }
            catch (error) { console.warn('[Kanban] Falha ao marcar a notificação como lida.', error); }
            close();
            scheduleRefresh();
            location.assign(href);
        });
        document.addEventListener('click', event => {
            if (!panel.contains(event.target) && !button.contains(event.target)) close();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !panel.hidden) {
                event.stopImmediatePropagation();
                close(true);
            }
        }, true);
        document.addEventListener('visibilitychange', scheduleRefresh);
        window.addEventListener('focus', scheduleRefresh);
        window.addEventListener('resize', positionPanel);
        window.addEventListener('scroll', positionPanel, true);
    }

    function stop() {
        if (!button || !userId) return;
        userId = null;
        requestId++;
        clearTimeout(refreshTimer);
        clearInterval(fallbackTimer);
        if (channel) getSupabaseClient()?.removeChannel(channel);
        channel = null;
        close();
        list.replaceChildren();
        setBadge(0);
        button.hidden = true;
    }

    function start(id) {
        const client = getSupabaseClient();
        if (!id || !client || !document.getElementById('themeToggleBtn') || userId === id) return;
        stop();
        if (!button) bind();
        userId = id;
        button.hidden = false;
        const filter = { schema: 'public', table: TABLE, filter: `user_id=eq.${id}` };
        channel = client.channel('kanban_notifications_header')
            .on('postgres_changes', { ...filter, event: 'INSERT' }, scheduleRefresh)
            .on('postgres_changes', { ...filter, event: 'UPDATE' }, scheduleRefresh)
            .subscribe(scheduleRefresh);
        // O Realtime não filtra exclusões por usuário; a consulta periódica também cobre reconexões.
        fallbackTimer = setInterval(scheduleRefresh, 60_000);
        refresh();
    }

    return { start, stop };
})();
