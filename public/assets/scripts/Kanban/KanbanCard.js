// KanbanCard.js — componente de cartão de tarefa do Quadro Kanban.
// JavaScript puro (o projeto é estático, sem build/React). Recebe um KanbanTask (ver
// data/KanbanMocks.js) e a lista de tags do quadro, e devolve um elemento DOM pronto para ser
// inserido numa coluna. Mostra as tags de status (com a cor de cada uma) e o menu de ações (⋯).
//
// Estrutura: .kb-card (item arrastável, sem visual próprio) > .kb-card-body (visual do cartão).
// A separação existe porque o SortableJS posiciona o "clone" de arrasto via `transform` no
// elemento externo — a rotação/escala do efeito de arrasto é aplicada no .kb-card-body.

const KanbanCard = (function () {
    'use strict';

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
        ));
    }

    /** "Prioridade Média" -> "media"; "Desenvolvimento" -> "desenvolvimento" (para classes CSS). */
    function slug(value) {
        return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    function initials(name) {
        const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return '?';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    /** Matiz estável por nome, para que cada pessoa tenha sempre o mesmo avatar colorido. */
    function avatarHue(name) {
        let hash = 0;
        const text = String(name || '');
        for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
        return hash % 360;
    }

    function avatarHtml(name, avatarUrl) {
        const preset = KanbanAvatars.find(avatarUrl);
        if (preset) return `<span class="kb-avatar kb-avatar--preset" style="--avatar-position:${preset.position}" aria-hidden="true"></span>`;
        if (!name) return '<span class="kb-avatar kb-avatar--empty" aria-hidden="true"><i class="fas fa-user"></i></span>';
        if (/^https?:\/\//i.test(avatarUrl || '')) {
            return `<img class="kb-avatar" src="${escapeHtml(avatarUrl)}" alt="" loading="lazy" draggable="false" referrerpolicy="no-referrer">`;
        }
        return `<span class="kb-avatar" style="--kb-hue:${avatarHue(name)}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
    }

    /** Chips das tags de status do cartão (a cor vem do banco, validada como #RRGGBB). */
    function tagsHtml(task, tags) {
        const selected = new Set(task.tagIds || []);
        return (tags || []).filter(tag => selected.has(tag.id))
            .map(t => `<span class="kb-tag" style="--tone:${escapeHtml(t.color)}"><i class="kb-tag-dot" aria-hidden="true"></i>${escapeHtml(t.name)}</span>`)
            .join('');
    }

    /** 'YYYY-MM-DD' -> Date local à meia-noite (sem deslocamento de fuso). */
    function parseDue(value) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }

    /** Situação do prazo: { label, title, state } com state = overdue | today | soon | later. */
    function dueInfo(value, now, done) {
        const due = parseDue(value);
        if (!due) return null;
        const today = new Date(now || Date.now());
        today.setHours(0, 0, 0, 0);
        const days = Math.round((due - today) / 86400000);
        const sameYear = due.getFullYear() === today.getFullYear();
        const label = due.toLocaleDateString('pt-BR', sameYear ? { day: '2-digit', month: 'short' } : { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
        const full = due.toLocaleDateString('pt-BR');
        let state = 'later', note = '';
        // Tarefa concluída: o prazo fica verde e deixa de indicar "vence"/"venceu"
        if (done) return { label, state: 'done', title: `Prazo: ${full} (concluído)` };
        if (days < 0) { state = 'overdue'; note = days === -1 ? 'venceu ontem' : `venceu há ${-days} dias`; }
        else if (days === 0) { state = 'today'; note = 'vence hoje'; }
        else if (days === 1) { state = 'soon'; note = 'vence amanhã'; }
        else if (days <= 3) { state = 'soon'; note = `vence em ${days} dias`; }
        else { note = `vence em ${days} dias`; }
        return { label, state, title: `Prazo: ${full} (${note})` };
    }

    /** Tarefa com a tag "Concluído" (também "Concluída"/"Concluido"; sem diferenciar acento ou caixa). */
    function isDone(task, tags) {
        return (task.tagIds || []).some(id => {
            const t = (tags || []).find(x => x.id === id);
            return t && slug(t.name).startsWith('conclu');
        });
    }

    function dueHtml(task, tags) {
        const d = dueInfo(task.dueDate, undefined, isDone(task, tags));
        if (!d) return '';
        return `<span class="kb-due kb-due--${d.state}" title="${escapeHtml(d.title)}">${escapeHtml(d.label)}</span>`;
    }

    /**
     * @param {KanbanTask} task
     * @param {KanbanTag[]} tags
     * @returns {string} HTML interno do cartão
     */
    function bodyHtml(task, tags, note) {
        const names = task.assignees;
        const assigneeLabel = names.length > 1 ? `${names.length} responsáveis` : names[0] || 'Sem responsável';
        const avatars = names.length
            ? names.slice(0, 3).map(name => avatarHtml(name, KanbanStore.avatarForName(name))).join('')
            : avatarHtml('', '');
        const comments = Number(task.comments) || 0;
        const attachments = Number(task.attachments) || 0;
        return `
            <div class="kb-card-body">
                <div class="kb-card-top">
                    <span class="kb-card-key">${escapeHtml(task.key)}</span>
                    <span class="kb-card-top-right">
                        ${note ? '' : `<span class="kb-priority kb-priority--${slug(task.priority)}">${escapeHtml(task.priority)}</span>`}
                        <button class="kb-card-menu-btn" type="button" data-card-menu="${escapeHtml(task.id)}" aria-haspopup="menu" aria-label="Ações de ${escapeHtml(task.key)}" title="Ações">
                            <i class="fas fa-ellipsis" aria-hidden="true"></i>
                        </button>
                    </span>
                </div>
                <h4 class="kb-card-summary">${escapeHtml(task.summary)}</h4>
                <div class="kb-card-tags">
                    ${tagsHtml(task, tags)}
                    ${note || !task.sector ? '' : `<span class="kb-sector kb-sector--${slug(task.sector)}">${escapeHtml(task.sector)}</span>`}
                </div>
                <div class="kb-card-footer">
                    <div class="kb-card-meta">
                        <button class="kb-meta kb-meta-button${comments ? '' : ' is-zero'}" type="button" data-card-comments="${escapeHtml(task.id)}" title="Comentários" aria-label="${comments} comentários em ${escapeHtml(task.key)}"><i class="far fa-comment" aria-hidden="true"></i>${comments}<span class="sr-only"> comentários</span></button>
                        <button class="kb-meta kb-meta-button${attachments ? '' : ' is-zero'}" type="button" data-card-attachments="${escapeHtml(task.id)}" title="Anexos (inclui arquivos dos comentários)" aria-label="${attachments} anexos em ${escapeHtml(task.key)}"><i class="fas fa-paperclip" aria-hidden="true"></i>${attachments}<span class="sr-only"> anexos</span></button>
                        ${dueHtml(task, tags)}
                    </div>
                    ${note ? '' : `<div class="kb-card-assignee">
                        <span class="kb-card-assignee-name">${escapeHtml(assigneeLabel)}</span>
                        <span class="kb-card-assignee-avatars">${avatars}</span>
                    </div>`}
                </div>
            </div>`;
    }

    /**
     * Cria o elemento do cartão.
     * @param {KanbanTask} task
     * @param {KanbanTag[]} tags
     * @returns {HTMLElement}
     */
    function create(task, tags, note) {
        const el = document.createElement('article');
        el.className = 'kb-card' + (note ? ' is-note' : '');
        el.dataset.id = task.id;
        el.tabIndex = 0;
        el.setAttribute('aria-label', `${task.key}: ${task.summary}. ${note ? 'Nota privada.' : `Prioridade ${task.priority}. Responsáveis: ${task.assignees.join(', ') || 'sem responsável'}.`}`);
        el.innerHTML = bodyHtml(task, tags, note);
        return el;
    }

    /**
     * Recria o cartão no mesmo lugar do DOM (usado depois de uma mudança de campo).
     * @param {HTMLElement} el
     * @param {KanbanTask} task
     * @param {KanbanTag[]} tags
     * @returns {HTMLElement} o novo elemento
     */
    function replace(el, task, tags, note) {
        const fresh = create(task, tags, note);
        el.replaceWith(fresh);
        return fresh;
    }

    return { create, replace, avatarHtml, tagsHtml, escapeHtml, slug, dueInfo, parseDue, isDone };
})();
