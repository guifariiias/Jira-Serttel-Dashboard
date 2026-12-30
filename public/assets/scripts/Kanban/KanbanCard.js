
const KanbanCard = (function () {
    'use strict';

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
        ));
    }

    function slug(value) {
        return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    function initials(name) {
        const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return '?';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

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

    function tagsHtml(task, tags) {
        const selected = new Set(task.tagIds || []);
        return (tags || []).filter(tag => selected.has(tag.id))
            .map(t => `<span class="kb-tag" style="--tone:${escapeHtml(t.color)}"><i class="kb-tag-dot" aria-hidden="true"></i>${escapeHtml(t.name)}</span>`)
            .join('');
    }

    function parseDue(value) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
        if (!m) return null;
        const date = new Date(Number(m[1]), Number(m[2])-1, Number(m[3]));
        return date.getMonth() === Number(m[2])-1 && date.getDate() === Number(m[3]) ? date : null;
    }

    function dueInfo(value, now, done) {
        const due = parseDue(value);
        if (!due) return null;
        const today = parseDue(new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(now ?? Date.now()));
        today.setHours(0, 0, 0, 0);
        const days = Math.round((due - today) / 86400000);
        const sameYear = due.getFullYear() === today.getFullYear();
        const label = due.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: sameYear ? undefined : '2-digit' });
        const full = due.toLocaleDateString('pt-BR');
        let state = 'later', note = '';
        if (done) return { label, state: 'done', title: `Prazo: ${full} (concluído)` };
        if (days < 0) { state = 'overdue'; note = days === -1 ? 'venceu ontem' : `venceu há ${-days} dias`; }
        else if (days === 0) { state = 'today'; note = 'vence hoje'; }
        else if (days === 1) { state = 'soon'; note = 'vence amanhã'; }
        else if (days <= 3) { state = 'soon'; note = `vence em ${days} dias`; }
        else { note = `vence em ${days} dias`; }
        return { label, state, title: `Prazo: ${full} (${note})` };
    }

    function isDone(task, tags) {
        const done = name => /^(conclu|(entregues?|finalizad[oa]s?|arquivad[oa]s?)([\s\p{P}]|$))/iu.test((name || '').trim());
        const column = typeof KanbanStore !== 'undefined' && KanbanStore.findColumn(task.columnId);
        return !!(task.isArchived || column?.isArchived || done(column?.title) ||
            (task.tagIds || []).some(id => done((tags || []).find(t => t.id === id)?.name)));
    }

    function dueHtml(task, tags) {
        const d = dueInfo(task.dueDate, undefined, isDone(task, tags));
        if (!d) return '';
        return `<time class="kb-due kb-due--${d.state}" datetime="${escapeHtml(task.dueDate)}" title="${escapeHtml(d.title)}" aria-label="${escapeHtml(d.title)}">${escapeHtml(d.label)}</time>`;
    }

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
                        <span class="kb-card-assignee-name"><span${names.length > 1 ? ' class="kb-assignee-count"' : ''}>${escapeHtml(assigneeLabel)}</span></span>
                        <span class="kb-card-assignee-avatars">${avatars}</span>
                    </div>`}
                </div>
            </div>`;
    }

    function create(task, tags, note) {
        const el = document.createElement('article');
        el.className = 'kb-card' + (note ? ' is-note' : '');
        el.dataset.id = task.id;
        el.tabIndex = 0;
        el.setAttribute('aria-label', `${task.key}: ${task.summary}. ${note ? 'Nota privada.' : `Prioridade ${task.priority}. Responsáveis: ${task.assignees.join(', ') || 'sem responsável'}.`}`);
        el.innerHTML = bodyHtml(task, tags, note);
        return el;
    }

    function replace(el, task, tags, note) {
        const fresh = create(task, tags, note);
        el.replaceWith(fresh);
        return fresh;
    }

    return { create, replace, avatarHtml, tagsHtml, escapeHtml, slug, dueInfo, parseDue, isDone };
})();
