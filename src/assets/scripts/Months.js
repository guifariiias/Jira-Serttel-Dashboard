// Months.js — carregamento, combinação e persistência de meses (biblioteca de meses salvos, modal de seleção)

    function saveCurrentMonthState() {
        if (!allIssues.length || !config.mes) return;
        if (isMergedView) return; // não criar/gravar entrada na biblioteca ao visualizar múltiplos meses combinados
        if (!MONTH_ORDER.includes(config.mes)) return; // nunca grava mês com nome inválido (ex.: 'Agosto/2026')
        const key = buildMonthKey(config.mes, config.ano);
        const activeSectorsArray = Array.from(activeSectors.entries()).filter(([,v])=>v).map(([k])=>k);
        saveMonth(key, {
            mes: config.mes, ano: config.ano,
            dataInicio: config.dataInicio, dataFim: config.dataFim,
            source: 'Dados fixos',
            savedAt: new Date().toLocaleString('pt-BR'),
            issues: allIssues,
            resolvedTypes: [...config.resolvedTypes],
            criticalPriorities: [...config.criticalPriorities],
            activeSectors: activeSectorsArray
        });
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

    function loadMonth(mes, ano, issues, inicio, fim) {
        showLoadingOverlay(`Carregando ${mes}/${ano}...`);
        setTimeout(() => {
            isMergedView = false;
            allIssues = issues;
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

    function initDefaultMonths() {
        const months = [
            { nome: 'Janeiro',  ano: '2026', dados: janeiroData,   inicio: '01/01/2026', fim: '31/01/2026' },
            { nome: 'Fevereiro',ano: '2026', dados: fevereiroData, inicio: '01/02/2026', fim: '28/02/2026' },
            { nome: 'Março',    ano: '2026', dados: marcoData,     inicio: '01/03/2026', fim: '31/03/2026' },
            { nome: 'Abril',    ano: '2026', dados: abrilData,     inicio: '01/04/2026', fim: '30/04/2026' },
            { nome: 'Maio',     ano: '2026', dados: maioData,      inicio: '01/05/2026', fim: '31/05/2026' },
            { nome: 'Junho',    ano: '2026', dados: junhoData,     inicio: '01/06/2026', fim: '30/06/2026' },
            { nome: 'Julho',    ano: '2026', dados: julhoData,     inicio: '01/07/2026', fim: '31/07/2026' },
            { nome: 'Agosto',   ano: '2026', dados: agostoData,    inicio: '01/08/2026', fim: '31/08/2026' },
            { nome: 'Setembro', ano: '2026', dados: setembroData,  inicio: '01/09/2026', fim: '30/09/2026' },
            { nome: 'Outubro',  ano: '2026', dados: outubroData,   inicio: '01/10/2026', fim: '31/10/2026' },
            { nome: 'Novembro', ano: '2026', dados: novembroData,  inicio: '01/11/2026', fim: '30/11/2026' },
            { nome: 'Dezembro', ano: '2026', dados: dezembroData,  inicio: '01/12/2026', fim: '31/12/2026' },
        ];
        months.forEach(m => {
            const key = buildMonthKey(m.nome, m.ano);
            const saved = getSavedMonths();
            if (!saved[key] && m.dados.length) {
                const sectors = [...new Set(m.dados.map(i => i.setor && i.setor.trim() ? i.setor : 'Não informado'))];
                saveMonth(key, {
                    mes: m.nome, ano: m.ano,
                    dataInicio: m.inicio, dataFim: m.fim,
                    source: 'Dados fixos (planilhas)',
                    savedAt: new Date().toLocaleString('pt-BR'),
                    issues: m.dados,
                    resolvedTypes: [...new Set(m.dados.map(i=>i.resolucao))],
                    criticalPriorities: [...new Set(m.dados.map(i=>i.prioridade).filter(p=>/critica|gravíssima/i.test(p)))],
                    activeSectors: sectors
                });
            }
        });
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
        const keys = getSortedMonthKeys(saved); // sempre em ordem cronológica (Jan..Dez, ano a ano), não a ordem vinda do Supabase
        if (!keys.length) {
            grid.innerHTML = '<div class="empty-saved"><i class="fas fa-inbox"></i>Nenhum mês disponível.<br>Entre em contato com o administrador.</div>';
            return;
        }
        // Exclusão de meses desativada por enquanto: o botão "Excluir" não é mais renderizado no card,
        // mas deleteImportedMonth() e o modal de confirmação continuam no código. Para reativar, devolva
        // ao footer do card: <button type="button" class="btn-del-month" onclick="event.stopPropagation(); deleteImportedMonth('KEY')">
        grid.innerHTML = keys.map(k => {
            const e = saved[k];
            const isSelected = selectedMonthKeys.has(k);
            const isImported = e.source === 'Importado manualmente';
            return `<div class="saved-month-card ${isSelected ? 'selected-month' : ''} ${isImported ? 'is-imported' : ''}" onclick="toggleMonthSelection('${k}')">
                        <div class="month-check-icon"><i class="fas fa-check"></i></div>
                        <span class="month-name"><i class="fas fa-calendar-check"></i> ${e.mes}/${e.ano}</span>
                        <span class="month-count"><i class="fas fa-ticket-alt"></i> ${e.issues.length} chamados</span>
                        ${isImported ? `<div class="saved-month-card-footer">
                            <span class="month-source">${e.source}</span>
                        </div>` : `<div class="saved-month-card-footer">
                            <span class="month-source">Base do sistema</span>
                        </div>`}
                    </div>`;
        }).join('');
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
            // com 1 mês, usa o nome real (ex.: 'Agosto'); o rótulo combinado só vale para múltiplos meses
            config.mes = entries.length === 1 ? entries[0].mes : periodoLabel;
            config.ano = entries[entries.length - 1].ano;
            config.dataInicio = inicio;
            config.dataFim = fim;
            config.resolvedTypes = new Set(mergedIssues.map(i => i.resolucao).filter(Boolean));
            config.criticalPriorities = new Set(['Crítica','Gravíssima']);
            initActiveSectorsFromIssues();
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