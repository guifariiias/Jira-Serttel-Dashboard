// Sidebar.js — navegação lateral compartilhada (Dashboard e Quadro Kanban).
//
// Responsabilidades:
//   1. Renderizar os itens de navegação a partir de uma única configuração (SIDEBAR_NAV),
//      para que index.html e kanban.html nunca fiquem dessincronizados.
//   2. Marcar o item da rota ativa (data-page do <body>) com aria-current + indicador lateral.
//   3. Estado expandido/recolhido (isCollapsed): alterna a classe `sidebar-collapsed` no <html>
//      e persiste a escolha em localStorage. A classe também é aplicada por um script inline no
//      <head> (antes do primeiro paint) para não haver "flicker" nem layout shift ao carregar.
//   4. Tooltip dos itens quando a sidebar está recolhida (só ícones).
//   5. No mobile (≤ 1100px) a sidebar continua sendo o drawer existente; o recolhimento é
//      desktop-only (ver sidebar.css).
//
// Este arquivo não depende de nenhum outro script do projeto.

(function () {
    'use strict';

    const SIDEBAR_COLLAPSED_KEY = 'serttel_sidebar_collapsed';
    const SIDEBAR_DESKTOP_QUERY = '(min-width: 1101px)';

    /**
     * @typedef {Object} SidebarItem
     * @property {string} key      Identificador da rota (comparado com <body data-page>).
     * @property {string} label    Rótulo exibido no estado expandido / tooltip no recolhido.
     * @property {string} icon     Classe Font Awesome (ex.: "fa-house").
     * @property {string} href     Destino do link.
     * @property {string} [badge]  Texto de destaque (ex.: "Novo").
     *
     * @typedef {Object} SidebarSection
     * @property {string|null} title  Título da seção (null = sem título).
     * @property {SidebarItem[]} items
     */

    /** @type {SidebarSection[]} */
    const SIDEBAR_NAV = [
        {
            title: null,
            items: [
                { key: 'dashboard', label: 'Dashboard', icon: 'fa-house', href: 'index.html' }
            ]
        },
        {
            title: 'Projetos',
            items: [
                { key: 'kanban', label: 'Quadro de Tarefas', icon: 'fa-table-columns', href: 'tarefas.html' },
                { key: 'kanban-archive', label: 'Tarefas arquivadas', icon: 'fa-box-archive', href: 'tarefas.html#arquivadas' }
            ]
        },
        {
            title: 'Visão geral',
            items: [
                { key: 'stats',   label: 'Indicadores',            icon: 'fa-gauge-high',  href: 'index.html#statsGrid' },
                { key: 'filters', label: 'Filtros & Setores',      icon: 'fa-sliders-h',   href: 'index.html#filtersPanel' },
                { key: 'charts2', label: 'Relatores & Resolução',  icon: 'fa-chart-column', href: 'index.html#chartsSection2' }
            ]
        },
        {
            title: 'Tendências',
            items: [
                { key: 'timeline', label: 'Linha do tempo',     icon: 'fa-calendar-week', href: 'index.html#timelineSection' },
                { key: 'evolution', label: 'Evolução por setor', icon: 'fa-layer-group',   href: 'index.html#setorEvolutionSection' },
                { key: 'heatmap',  label: 'Mapa de calor',      icon: 'fa-th',            href: 'index.html#heatmapSection' }
            ]
        },
        {
            title: 'Dados',
            items: [
                { key: 'table', label: 'Chamados', icon: 'fa-list-ul', href: 'index.html#chamadosTable' }
            ]
        }
    ];

    function escapeText(value) {
        return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function isDesktop() {
        return window.matchMedia(SIDEBAR_DESKTOP_QUERY).matches;
    }

    // -------------------- Renderização --------------------
    // Com URLs sem extensão (/ e /kanban) um link "index.html#x" apontaria para outra URL e
    // recarregaria a página. Quando o destino é a própria página, usamos só a âncora (#x).
    function resolveHref(href, activePage) {
        const currentFile = activePage === 'kanban' ? 'tarefas.html' : 'index.html';
        const i = href.indexOf('#');
        const file = i === -1 ? href : href.slice(0, i);
        return (file === currentFile && i !== -1) ? href.slice(i) : href;
    }

    function renderSidebarNav(activePage) {
        const container = document.getElementById('sidebarNavItems');
        if (!container) return;

        container.innerHTML = SIDEBAR_NAV.map(section => {
            const title = section.title
                ? `<span class="sidebar-nav-label"><span class="sidebar-nav-label-text">${escapeText(section.title)}</span></span>`
                : '';
            const items = section.items.map(item => {
                const isActive = item.key === activePage;
                const badge = item.badge ? `<span class="sidebar-link-badge">${escapeText(item.badge)}</span>` : '';
                return `<a class="sidebar-link${isActive ? ' active' : ''}"`
                    + ` href="${escapeText(resolveHref(item.href, activePage))}" data-nav="${escapeText(item.key)}" data-label="${escapeText(item.label)}"`
                    + `${isActive ? ' aria-current="page"' : ''}>`
                    + `<span class="sidebar-link-icon"><i class="fas ${escapeText(item.icon)}" aria-hidden="true"></i></span>`
                    + `<span class="sidebar-link-label">${escapeText(item.label)}</span>`
                    + badge
                    + `</a>`;
            }).join('');
            return title + items;
        }).join('');
    }

    // -------------------- Estado expandido / recolhido --------------------
    function isSidebarCollapsed() {
        return document.documentElement.classList.contains('sidebar-collapsed');
    }

    function syncToggleA11y() {
        const toggle = document.getElementById('sidebarToggle');
        if (!toggle) return;
        const collapsed = isSidebarCollapsed();
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expandir menu' : 'Recolher menu');
        toggle.setAttribute('title', collapsed ? 'Expandir menu' : 'Recolher menu');
    }

    function setSidebarCollapsed(collapsed) {
        document.documentElement.classList.toggle('sidebar-collapsed', collapsed);
        try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch (e) { /* storage indisponível */ }
        syncToggleA11y();
        hideSidebarTip();
    }

    function toggleSidebarCollapsed() {
        setSidebarCollapsed(!isSidebarCollapsed());
    }

    // -------------------- Tooltip (somente recolhido) --------------------
    // Elemento próprio posicionado com `position: fixed`: o <nav> tem overflow-y:auto, que
    // cortaria um tooltip absoluto, e o tooltip global (Tooltip.js) abre acima do alvo — aqui
    // precisamos dele ao lado direito do ícone.
    let sidebarTip = null;

    function ensureSidebarTip() {
        if (sidebarTip) return sidebarTip;
        sidebarTip = document.createElement('div');
        sidebarTip.id = 'sidebarTip';
        sidebarTip.className = 'sidebar-tip';
        sidebarTip.setAttribute('role', 'tooltip');
        document.body.appendChild(sidebarTip);
        return sidebarTip;
    }

    function showSidebarTip(target) {
        if (!isSidebarCollapsed() || !isDesktop()) return;
        const text = target.getAttribute('data-label');
        if (!text) return;
        const tip = ensureSidebarTip();
        tip.textContent = text;
        const rect = target.getBoundingClientRect();
        tip.style.top = (rect.top + rect.height / 2) + 'px';
        tip.style.left = (rect.right + 12) + 'px';
        tip.classList.add('active');
    }

    function hideSidebarTip() {
        if (sidebarTip) sidebarTip.classList.remove('active');
    }

    function bindSidebarTips() {
        const nav = document.getElementById('sidebarNav');
        if (!nav) return;
        nav.addEventListener('mouseover', e => {
            const link = e.target.closest('.sidebar-link[data-label]');
            if (link) showSidebarTip(link);
        });
        nav.addEventListener('mouseout', e => {
            const link = e.target.closest('.sidebar-link[data-label]');
            if (link && (!e.relatedTarget || !link.contains(e.relatedTarget))) hideSidebarTip();
        });
        nav.addEventListener('focusin', e => {
            const link = e.target.closest('.sidebar-link[data-label]');
            if (link) showSidebarTip(link);
        });
        nav.addEventListener('focusout', hideSidebarTip);
        nav.addEventListener('scroll', hideSidebarTip, { passive: true });
    }

    // -------------------- Mobile: fecha o drawer ao navegar --------------------
    function bindDrawerAutoClose() {
        const sidebar = document.getElementById('appSidebar');
        if (!sidebar) return;
        sidebar.addEventListener('click', e => {
            if (!e.target.closest('.sidebar-link')) return;
            if (!isDesktop()) sidebar.classList.remove('open');
        });
    }

    // -------------------- Inicialização --------------------
    function initSidebar() {
        const activePage = document.body.getAttribute('data-page') || 'dashboard';
        renderSidebarNav(activePage);

        const toggle = document.getElementById('sidebarToggle');
        if (toggle) toggle.addEventListener('click', toggleSidebarCollapsed);
        syncToggleA11y();

        bindSidebarTips();
        bindDrawerAutoClose();

        // Só habilita as transições depois do primeiro paint: assim o estado salvo é aplicado
        // instantaneamente ao carregar a página (sem animar de "expandido" para "recolhido").
        requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('sidebar-ready')));
    }

    window.SerttelSidebar = {
        init: initSidebar,
        setCollapsed: setSidebarCollapsed,
        toggle: toggleSidebarCollapsed,
        isCollapsed: isSidebarCollapsed,
        setBadge: function (key, count) {
            const link = document.querySelector(`[data-nav="${escapeText(key)}"]`);
            if (!link) return;
            let badge = link.querySelector('.sidebar-link-badge');
            if (!count) {
                if (badge) badge.remove();
                link.classList.remove('is-notification');
                return;
            }
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'sidebar-link-badge';
                link.appendChild(badge);
            }
            badge.textContent = String(count);
            badge.removeAttribute('title');
            badge.setAttribute('aria-label', `${count} tarefa${count === 1 ? '' : 's'} nova${count === 1 ? '' : 's'} atribuída${count === 1 ? '' : 's'} a você`);
            link.classList.add('is-notification');
        },
        NAV: SIDEBAR_NAV
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSidebar);
    } else {
        initSidebar();
    }
})();
