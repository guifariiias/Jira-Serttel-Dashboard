// UIPrefs.js — preferências de interface (filtros, painéis colapsados, paginação, ordenação) persistidas em localStorage

    function saveUIPrefs() {
        const prefs = getPrefs();
        prefs.filterRelator    = document.getElementById('filterRelator').value;
        prefs.filterSetor      = document.getElementById('filterSetor').value;
        prefs.filterPrioridade = document.getElementById('filterPrioridade').value;
        prefs.filterResolucao  = document.getElementById('filterResolucao').value;
        prefs.searchText       = document.getElementById('searchText').value;
        prefs.pageSize         = pageSize;
        prefs.sortColumn       = sortColumn;
        prefs.sortDirection    = sortDirection;
        prefs.theme           = document.body.classList.contains('theme-dark') ? 'dark' : 'light';
        prefs.filtersPanelCollapsed = document.getElementById('filtersPanel')
            ? document.getElementById('filtersPanel').classList.contains('collapsed') : false;
        prefs.collapsedSections = Array.from(
            document.querySelectorAll('.charts-section.collapsed, .timeline-box.collapsed')
        ).map(el => el.id).filter(Boolean);
        prefs.selectedMonthKeys = Array.from(selectedMonthKeys);
        if (typeof getSlaPeriod === 'function') prefs.slaPeriod = getSlaPeriod();
        savePrefs(prefs);
    }

    function restoreUIPrefs() {
        const prefs = getPrefs();
        if (typeof restoreSlaPeriodPref === 'function') restoreSlaPeriodPref();
        if (prefs.theme) {
            applyTheme(prefs.theme);
        }
        if (prefs.pageSize) {
            pageSize = parseInt(prefs.pageSize) || 25;
            const psSel = document.getElementById('pageSizeSelect');
            if (psSel) psSel.value = String(pageSize);
        }
        if (prefs.sortColumn) sortColumn = prefs.sortColumn;
        if (prefs.sortDirection === 'asc' || prefs.sortDirection === 'desc') sortDirection = prefs.sortDirection;
        if (Array.isArray(prefs.selectedMonthKeys) && prefs.selectedMonthKeys.length) {
            selectedMonthKeys = new Set(prefs.selectedMonthKeys);
        }
        if (prefs.filtersPanelCollapsed) {
            const panel  = document.getElementById('filtersPanel');
            const toggle = document.getElementById('filtersPanelToggle');
            if (panel && !panel.classList.contains('collapsed')) {
                panel.classList.add('collapsed');
                if (toggle) {
                    toggle.setAttribute('aria-expanded', 'false');
                    toggle.setAttribute('aria-label', 'Expandir filtros');
                }
            }
        }
        if (Array.isArray(prefs.collapsedSections)) {
            prefs.collapsedSections.forEach(id => {
                const sec = document.getElementById(id);
                if (sec) {
                    sec.classList.add('collapsed');
                    const toggle = sec.querySelector('.charts-section-toggle') || sec.querySelector('.timeline-box-toggle');
                    if (toggle) {
                        toggle.setAttribute('aria-expanded', 'false');
                        toggle.setAttribute('aria-label', sec.classList.contains('timeline-box') ? 'Expandir seção' : 'Expandir gráficos');
                    }
                }
            });
        }
    }

    function restoreFilterValues() {
        const prefs = getPrefs();
        if (prefs.filterRelator)    { const el = document.getElementById('filterRelator');    if (el && [...el.options].some(o=>o.value===prefs.filterRelator))    el.value = prefs.filterRelator;    }
        if (prefs.filterSetor)      { const el = document.getElementById('filterSetor');      if (el && [...el.options].some(o=>o.value===prefs.filterSetor))      el.value = prefs.filterSetor;      }
        if (prefs.filterPrioridade) { const el = document.getElementById('filterPrioridade'); if (el && [...el.options].some(o=>o.value===prefs.filterPrioridade)) el.value = prefs.filterPrioridade; }
        if (prefs.filterResolucao)  { const el = document.getElementById('filterResolucao');  if (el && [...el.options].some(o=>o.value===prefs.filterResolucao))  el.value = prefs.filterResolucao;  }
        if (prefs.searchText !== undefined) { const el = document.getElementById('searchText'); if (el) el.value = prefs.searchText; }
    }

    function toggleFiltersPanel() {
        const panel = document.getElementById('filtersPanel');
        const toggle = document.getElementById('filtersPanelToggle');
        if (!panel || !toggle) return;
        const collapsed = panel.classList.toggle('collapsed');
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expandir filtros' : 'Recolher filtros');
        saveUIPrefs();
    }

    function toggleChartsSection(sectionId) {
        const section = document.getElementById(sectionId);
        if (!section) return;
        const toggle = section.querySelector('.charts-section-toggle');
        const collapsed = section.classList.toggle('collapsed');
        if (toggle) {
            toggle.setAttribute('aria-expanded', String(!collapsed));
            toggle.setAttribute('aria-label', collapsed ? 'Expandir gráficos' : 'Recolher gráficos');
        }
        saveUIPrefs();
    }

    function toggleTimelineSection(sectionId) {
        const section = document.getElementById(sectionId);
        if (!section) return;
        const content = section.querySelector('.timeline-box-content');
        const toggle = section.querySelector('.timeline-box-toggle');
        const collapsed = section.classList.toggle('collapsed');
        if (toggle) {
            toggle.setAttribute('aria-expanded', String(!collapsed));
            toggle.setAttribute('aria-label', collapsed ? 'Expandir seção' : 'Recolher seção');
        }

        const resizeCharts = () => {
            if (typeof timelineChart !== 'undefined' && timelineChart) {
                timelineChart.resize();
                timelineChart.update();
            }
            if (typeof setorTimelineChart !== 'undefined' && setorTimelineChart) {
                setorTimelineChart.resize();
                setorTimelineChart.update();
            }
        };

        // A seção leva 0.38s (max-height) para recolher/expandir. Antes, o resize()
        // era chamado num setTimeout fixo de 180ms — no meio da animação — o que
        // fazia o Chart.js capturar uma altura de contêiner intermediária e
        // distorcer o gráfico. Agora esperamos o fim real da transição.
        if (content) {
            let done = false;
            const onTransitionEnd = (e) => {
                if (e.target !== content || e.propertyName !== 'max-height') return;
                done = true;
                content.removeEventListener('transitionend', onTransitionEnd);
                resizeCharts();
            };
            content.addEventListener('transitionend', onTransitionEnd);
            // Fallback de segurança caso o evento não dispare (ex.: prefers-reduced-motion)
            setTimeout(() => {
                if (done) return;
                content.removeEventListener('transitionend', onTransitionEnd);
                resizeCharts();
            }, 450);
        } else {
            requestAnimationFrame(() => setTimeout(resizeCharts, 180));
        }

        saveUIPrefs();
    }
