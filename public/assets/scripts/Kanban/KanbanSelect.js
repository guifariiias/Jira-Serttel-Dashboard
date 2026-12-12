// KanbanSelect.js — seletor personalizado e animado que "veste" os <select class="kb-input"> do Kanban.
// O <select> nativo continua no DOM (escondido): .value, o evento "change", form.reset() e as listas
// preenchidas por innerHTML continuam funcionando — o componente apenas espelha o estado dele.
// Teclado: Enter/Espaço/↓/↑ abrem; ↑/↓/Home/End navegam; Enter escolhe; Esc fecha; digitar salta à opção.

const KanbanSelect = (function () {
    'use strict';

    const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    let openInstance = null;
    let uid = 0;

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function enhance(select) {
        if (!select || select.dataset.ksReady) return null;
        select.dataset.ksReady = '1';
        const id = 'ks' + (++uid);

        const wrap = document.createElement('div');
        wrap.className = 'ks';
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'kb-input ks-trigger';
        trigger.setAttribute('role', 'combobox');
        trigger.setAttribute('aria-haspopup', 'listbox');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-controls', id + '-list');
        trigger.innerHTML = '<span class="ks-label"></span><i class="fas fa-chevron-down ks-chevron" aria-hidden="true"></i>';
        const labelEl = trigger.firstChild;
        const showAvatars = select.hasAttribute('data-avatars');
        const selectedAvatar = document.createElement('span');
        if (showAvatars) {
            selectedAvatar.className = 'ks-avatar';
            selectedAvatar.setAttribute('aria-hidden', 'true');
            trigger.insertBefore(selectedAvatar, labelEl);
        }

        const list = document.createElement('ul');
        list.className = 'ks-list';
        list.id = id + '-list';
        list.setAttribute('role', 'listbox');
        list.tabIndex = -1;

        select.parentNode.insertBefore(wrap, select);
        // O botão vem ANTES do <select>: o primeiro controle dentro de um <label> é o que ele aciona ao ser
        // clicado. Assim clicar no texto ("Setor", "Prioridade"…) abre ESTE seletor, e não a caixa nativa.
        wrap.appendChild(trigger);
        wrap.appendChild(select);
        select.classList.add('ks-native');
        select.tabIndex = -1;
        select.setAttribute('aria-hidden', 'true');

        // nome acessível: usa o texto do <label> que envolve o select (ou o aria-label dele)
        const lab = select.closest('label');
        const labText = lab && lab.querySelector('span') ? lab.querySelector('span').textContent.trim() : (select.getAttribute('aria-label') || '');
        if (labText) { trigger.setAttribute('aria-label', labText); list.setAttribute('aria-label', labText); }

        let active = -1;
        let typed = '', typedTimer = null;

        function options() { return Array.from(select.options); }

        function optionAvatar(option) {
            return option?.value ? KanbanCard.avatarHtml(option.textContent, KanbanStore.avatarForName(option.value)) : '';
        }

        // Só o rótulo do botão é atualizado a cada mudança; a lista de opções é montada ao abrir (barato em PCs fracos).
        function refresh() {
            const opts = options();
            const sel = select.selectedIndex;
            labelEl.textContent = sel >= 0 && opts[sel] ? opts[sel].textContent : '';
            if (showAvatars) {
                selectedAvatar.hidden = !opts[sel]?.value;
                selectedAvatar.innerHTML = optionAvatar(opts[sel]);
            }
            labelEl.classList.toggle('is-placeholder', sel < 0 || !opts[sel] || opts[sel].value === '' || opts[sel].value === 'all');
            trigger.disabled = select.disabled || !opts.length;
            if (openInstance === api) renderList();
        }

        function renderList() {
            const opts = options();
            const sel = select.selectedIndex;
            list.innerHTML = opts.map((o, i) => `
                <li class="ks-option${i === sel ? ' is-selected' : ''}" role="option" id="${id}-o${i}" data-i="${i}" aria-selected="${i === sel}"${o.disabled ? ' aria-disabled="true"' : ''} style="--i:${Math.min(i, 12)}">
                    ${showAvatars && o.value ? `<span class="ks-avatar" aria-hidden="true">${optionAvatar(o)}</span>` : ''}
                    <span class="ks-option-text">${esc(o.textContent)}</span><i class="fas fa-check ks-check" aria-hidden="true"></i>
                </li>`).join('');
        }

        function setActive(i, scroll) {
            const items = list.children;
            if (!items.length) return;
            active = Math.max(0, Math.min(items.length - 1, i));
            Array.from(items).forEach((li, k) => li.classList.toggle('is-active', k === active));
            trigger.setAttribute('aria-activedescendant', items[active].id);
            if (scroll !== false) items[active].scrollIntoView({ block: 'nearest' });
        }

        function place() {
            const r = trigger.getBoundingClientRect();
            const vh = window.innerHeight;
            const natural = Math.min(list.scrollHeight, 280);
            const below = vh - r.bottom - 12, above = r.top - 12;
            const up = below < Math.min(natural, 180) && above > below;
            const maxH = Math.max(120, Math.min(280, up ? above : below));
            list.style.minWidth = r.width + 'px';
            list.style.maxHeight = maxH + 'px';
            list.style.left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 160) - 8)) + 'px';
            list.classList.toggle('is-up', up);
            if (up) { list.style.top = 'auto'; list.style.bottom = (vh - r.top + 6) + 'px'; }
            else    { list.style.bottom = 'auto'; list.style.top = (r.bottom + 6) + 'px'; }
        }

        function open() {
            if (trigger.disabled || openInstance === api) return;
            if (openInstance) openInstance.close();
            openInstance = api;
            refresh();   // (já monta a lista, pois esta instância está aberta)
            document.body.appendChild(list);
            place();
            // força o estado inicial da animação antes de marcar como aberto
            void list.offsetWidth;
            list.classList.add('is-open');
            wrap.classList.add('is-open');
            trigger.setAttribute('aria-expanded', 'true');
            setActive(select.selectedIndex >= 0 ? select.selectedIndex : 0);
            window.addEventListener('resize', close, { passive: true });
            window.addEventListener('scroll', onScroll, true);
            document.addEventListener('pointerdown', onOutside, true);
        }

        function close(focusBack) {
            if (openInstance !== api) return;
            openInstance = null;
            list.classList.remove('is-open');
            wrap.classList.remove('is-open');
            trigger.setAttribute('aria-expanded', 'false');
            trigger.removeAttribute('aria-activedescendant');
            window.removeEventListener('resize', close);
            window.removeEventListener('scroll', onScroll, true);
            document.removeEventListener('pointerdown', onOutside, true);
            // tira do DOM depois da animação de saída
            setTimeout(() => { if (openInstance !== api && !list.classList.contains('is-open')) list.remove(); }, 180);
            if (focusBack === true) trigger.focus({ preventScroll: true });
        }

        function onScroll(e) { if (!list.contains(e.target)) close(); }
        function onOutside(e) {
            // clique no texto do próprio campo é tratado pelo <label> (que aciona o botão e alterna a lista)
            if (list.contains(e.target) || wrap.contains(e.target) || (lab && lab.contains(e.target))) return;
            close();
        }

        function choose(i) {
            const o = options()[i];
            if (!o || o.disabled) return;
            const changed = select.selectedIndex !== i;
            select.selectedIndex = i;
            refresh();
            close(true);
            if (changed) select.dispatchEvent(new Event('change', { bubbles: true }));
        }

        trigger.addEventListener('click', () => (openInstance === api ? close(true) : open()));
        trigger.addEventListener('keydown', e => {
            const isOpen = openInstance === api;
            const n = list.children.length;
            if (!isOpen) {
                if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); }
                return;
            }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
            else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
            else if (e.key === 'End') { e.preventDefault(); setActive(n - 1); }
            else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
            else if (e.key === 'Tab') { close(); }
            else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
                typed += e.key.toLowerCase();
                clearTimeout(typedTimer); typedTimer = setTimeout(() => { typed = ''; }, 600);
                const idx = options().findIndex(o => o.textContent.trim().toLowerCase().startsWith(typed));
                if (idx >= 0) setActive(idx);
            }
        });
        list.addEventListener('pointerdown', e => e.preventDefault()); // não rouba o foco do botão
        list.addEventListener('click', e => {
            e.stopPropagation(); // o painel de filtros (e afins) não conta isto como clique fora
            const li = e.target.closest('.ks-option');
            if (li) choose(Number(li.dataset.i));
        });
        list.addEventListener('pointermove', e => {
            const li = e.target.closest('.ks-option');
            if (li && Number(li.dataset.i) !== active) setActive(Number(li.dataset.i), false);
        });

        // clicar no <label> do campo foca o botão; mudanças de código refletem na interface
        select.addEventListener('focus', () => trigger.focus());
        select.addEventListener('change', refresh);
        Object.defineProperty(select, 'value', {
            configurable: true,
            get() { return valueDesc.get.call(this); },
            set(v) { valueDesc.set.call(this, v); refresh(); }
        });
        new MutationObserver(refresh).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
        const form = select.form || select.closest('form');
        if (form) form.addEventListener('reset', () => setTimeout(refresh, 0));

        const api = { refresh, close, el: wrap };
        refresh();
        return api;
    }

    function enhanceAll(root) {
        (root || document).querySelectorAll('select.kb-input:not([data-no-enhance])').forEach(enhance);
    }

    // Esc fecha só o seletor (sem fechar o modal por baixo)
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && openInstance) { e.stopPropagation(); openInstance.close(true); }
    }, true);

    return { enhance, enhanceAll };
})();
