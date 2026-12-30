
    function saveCurrentMonthState() {
        if (!allIssues.length || !config.mes) return;
        if (isMergedView) return;
        if (!MONTH_ORDER.includes(config.mes)) return;
        const key = buildMonthKey(config.mes, config.ano);
        const prefs = getPrefs();
        prefs.sectorsByMonth = { ...prefs.sectorsByMonth, [key]: Array.from(activeSectors).filter(([,v]) => v).map(([k]) => k) };
        savePrefs(prefs);
    }

    function initActiveSectorsFromIssues() {
        let unique = [...new Set(allIssues.map(i=>i.setor && i.setor.trim()!=='' ? i.setor : 'Não informado'))];
        activeSectors = new Map(unique.map(s=>[s,true]));
        buildSetorColorMap();
    }

    function applySavedSectorSelection(savedActiveSectors) {
        if (!Array.isArray(savedActiveSectors) || savedActiveSectors.length === 0) {
            initActiveSectorsFromIssues();
            return;
        }
        const newActive = new Map();
        for (let s of activeSectors.keys()) newActive.set(s, savedActiveSectors.includes(s));
        activeSectors = newActive;
    }


    function showLoadingOverlay(text) {
        const overlay = document.getElementById('loadingOverlay');
        const textEl = document.getElementById('loadingOverlayText');
        if (!overlay) return;
        if (textEl) textEl.textContent = text || 'Carregando chamados...';
        clearTimeout(loadingOverlayTimer);
        if (typeof setSlaLoading === 'function') setSlaLoading(true);
        overlay.classList.add('active');
        overlay.setAttribute('aria-hidden', 'false');
    }
    function hideLoadingOverlay(minVisibleMs) {
        const overlay = document.getElementById('loadingOverlay');
        if (!overlay) return;
        clearTimeout(loadingOverlayTimer);
        loadingOverlayTimer = setTimeout(() => {
            overlay.classList.remove('active');
            overlay.setAttribute('aria-hidden', 'true');
            if (typeof setSlaLoading === 'function') setSlaLoading(false);
        }, minVisibleMs || 0);
    }

    function chartMonths(entries) {
        return new Set(entries.map(({ mes, ano }) => {
            const month = MONTH_ORDER.indexOf(mes) + 1;
            return String(ano) + '-' + String(month).padStart(2, '0');
        }));
    }

    function loadMonth(mes, ano, issues, inicio, fim) {
        showLoadingOverlay(`Carregando ${mes}/${ano}...`);
        setTimeout(() => {
            isMergedView = false;
            allIssues = issues;
            config.chartMonths = chartMonths([{ mes, ano }]);
            config.mes = mes;
            config.ano = ano;
            config.dataInicio = inicio;
            config.dataFim = fim;
            config.resolvedTypes = new Set(issues.map(i=>i.resolucao).filter(Boolean));
            config.criticalPriorities = new Set(issues.map(i=>i.prioridade).filter(p=>/critica|gravíssima/i.test(p)));
            initActiveSectorsFromIssues();
            const saved = getSavedMonths();
            const key = buildMonthKey(mes, ano);
            if (saved[key]) {
                applySavedSectorSelection(saved[key].activeSectors);
            }
            populateFilters();
            updateDashboard();
            updateHeaderFromConfig();
            document.getElementById('dataSourceText').textContent = `${mes}/${ano} · ${issues.length} chamados`;
            document.getElementById('dataSourceExtra').textContent = '';
            hideLoadingOverlay(250);
        }, 30);
    }

    function updateHeaderFromConfig() {
        document.getElementById('headerDateStart').textContent = config.dataInicio || '—';
        document.getElementById('headerDateEnd').textContent = config.dataFim || '—';
        const badgePeriodText = document.getElementById('badgePeriodText');
        const badgeTotal = document.getElementById('badgeTotal');
        if (badgePeriodText) badgePeriodText.textContent = config.mes ? `Período: ${config.mes}/${config.ano}` : 'Nenhum mês selecionado';
        if (badgeTotal) badgeTotal.textContent = allIssues.length;
    }

    function openSavedModal() {
        renderSavedMonths();
        if (typeof refreshImportAvailability === 'function') refreshImportAvailability();
        if (typeof clearImportForm === 'function') clearImportForm();
        lockScroll();
        document.getElementById('savedModal').classList.add('open');
    }
    function closeSavedModal() {
        const modal = document.getElementById('savedModal');
        if (!modal || !modal.classList.contains('open')) return;
        unlockScroll();
        modal.classList.remove('open');
    }

    function openFaqModal() {
        lockScroll();
        document.getElementById('faqModal').classList.add('open');
    }
    function closeFaqModal() {
        const modal = document.getElementById('faqModal');
        if (!modal || !modal.classList.contains('open')) return;
        unlockScroll();
        modal.classList.remove('open');
    }


    function renderSavedMonths() {
        const grid = document.getElementById('savedMonthsGrid');
        const saved = getSavedMonths();
        const keys = getSortedMonthKeys(saved);
        if (!keys.length) {
            grid.innerHTML = '<div class="empty-saved"><i class="fas fa-inbox"></i>Nenhum mês disponível.<br>Entre em contato com o administrador.</div>';
            return;
        }
        grid.innerHTML = keys.map(k => {
            const e = saved[k];
            const isSelected = selectedMonthKeys.has(k);
            const isImported = e.source === 'Importado manualmente';
            return `<div class="month-option"><div class="saved-month-card ${isSelected ? 'selected-month' : ''} ${isImported ? 'is-imported' : ''}" role="button" tabindex="0" aria-pressed="${isSelected}" data-month-key="${escapeHtml(k)}">
                        <div class="month-check-icon"><i class="fas fa-check"></i></div>
                        <span class="month-name"><i class="fas fa-calendar-check"></i> ${escapeHtml(e.mes)}/${escapeHtml(e.ano)}</span>
                        <span class="month-count"><i class="fas fa-ticket-alt"></i> ${e.issues.length} chamados</span>
                        ${isImported ? `<div class="saved-month-card-footer">
                            <span class="month-source">${escapeHtml(e.source)}</span>
                        </div>` : `<div class="saved-month-card-footer">
                            <span class="month-source">Base do sistema</span>
                        </div>`}
                    </div></div>`;
        }).join('');
        grid.querySelectorAll('[data-month-key]').forEach(card => {
            const key = card.dataset.monthKey;
            card.addEventListener('click', () => toggleMonthSelection(key));
            card.addEventListener('keydown', event => {
                if (event.target === card && ['Enter',' '].includes(event.key)) {
                    event.preventDefault();
                    toggleMonthSelection(key);
                    Array.from(grid.querySelectorAll('[data-month-key]')).find(el => el.dataset.monthKey === key)?.focus();
                }
            });
            if (canEditMonths() && saved[key].source === 'Importado manualmente') {
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.textContent = 'Excluir mês';
                remove.className = 'btn-cancel';
                remove.addEventListener('click', event => { event.stopPropagation(); openDeleteMonthConfirmModal(key); });
                remove.setAttribute('aria-label', 'Excluir ' + saved[key].mes + ' de ' + saved[key].ano);
                card.after(remove);
            }
        });
        updateLoadButton();
    }

    function toggleMonthSelection(key) {
        if (selectedMonthKeys.has(key)) {
            selectedMonthKeys.delete(key);
        } else {
            selectedMonthKeys.add(key);
        }
        renderSavedMonths();
    }

    function updateLoadButton() {
        const btn = document.getElementById('btnLoadSelected');
        const txt = document.getElementById('btnLoadSelectedText');
        const n = selectedMonthKeys.size;
        btn.disabled = n === 0;
        if (n === 0) txt.textContent = 'Carregar selecionados';
        else if (n === 1) txt.textContent = 'Carregar 1 mês';
        else txt.textContent = `Carregar ${n} meses`;
    }

    function loadSelectedMonths() {
        const saved = getSavedMonths();
        const keys = Array.from(selectedMonthKeys);
        if (!keys.length) return;

        closeSavedModal();
        showLoadingOverlay(keys.length > 1 ? `Carregando ${keys.length} meses...` : 'Carregando mês...');

        setTimeout(() => {
            const entries = keys.map(k => saved[k]).filter(Boolean);
            if (!entries.length) { hideLoadingOverlay(); return; }
            entries.sort((a, b) => monthSortIndex(a.mes, a.ano) - monthSortIndex(b.mes, b.ano));

            const issueMap = new Map();
            entries.forEach(e => e.issues.forEach(i => issueMap.set(i.chave, i)));
            const mergedIssues = Array.from(issueMap.values());

            const mesNames = entries.map(e => `${e.mes}/${e.ano}`);
            const periodoLabel = mesNames.length === 1 ? mesNames[0] : mesNames.slice(0, -1).join(', ') + ' e ' + mesNames[mesNames.length - 1];
            const inicio = entries[0].dataInicio || '';
            const fim = entries[entries.length - 1].dataFim || '';

            isMergedView = entries.length > 1;
            allIssues = mergedIssues;
            config.chartMonths = chartMonths(entries);
            config.mes = entries.length === 1 ? entries[0].mes : periodoLabel;
            config.ano = entries[entries.length - 1].ano;
            config.dataInicio = inicio;
            config.dataFim = fim;
            config.resolvedTypes = new Set(mergedIssues.map(i => i.resolucao).filter(Boolean));
            config.criticalPriorities = new Set(['Crítica','Gravíssima']);
            initActiveSectorsFromIssues();
            const selected = getPrefs().sectorsByMonth?.[keys[0]];
            if (keys.length === 1 && Array.isArray(selected)) {
                for (const sector of activeSectors.keys()) activeSectors.set(sector, selected.includes(sector));
            }
            populateFilters();
            updateDashboard();

            document.getElementById('headerDateStart').textContent = inicio || '—';
            document.getElementById('headerDateEnd').textContent = fim || '—';
            const badgePeriodText = document.getElementById('badgePeriodText');
            const badgeTotal = document.getElementById('badgeTotal');
            if (badgePeriodText) badgePeriodText.textContent = `Período: ${periodoLabel}`;
            if (badgeTotal) badgeTotal.textContent = mergedIssues.length;
            document.getElementById('dataSourceText').textContent = entries.length === 1
                ? `${entries[0].mes}/${entries[0].ano} · ${mergedIssues.length} chamados`
                : `${entries.length} meses · ${mergedIssues.length} chamados`;
            document.getElementById('dataSourceExtra').textContent = '';

            saveUIPrefs();
            hideLoadingOverlay(250);
        }, 30);
    }

    function loadSavedMonth(key) {
        selectedMonthKeys = new Set([key]);
        loadSelectedMonths();
    }