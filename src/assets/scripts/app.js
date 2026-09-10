// app.js — ponto de entrada: liga os event listeners da UI e inicializa o dashboard

    document.getElementById('accessForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        const password = document.getElementById('accessPassword').value;
        const error = document.getElementById('accessError');
        const isValid = await isValidAccessPassword(password);
        if (isValid) {
            error.textContent = '';
            unlockDashboard();
            return;
        }
        error.textContent = 'Senha incorreta. Tente novamente.';
        document.getElementById('accessPassword').value = '';
        document.getElementById('accessPassword').focus();
    });

    document.getElementById('filterRelator').addEventListener('change', () => { updateDashboard(); saveUIPrefs(); });
    document.getElementById('filterSetor').addEventListener('change', () => { updateDashboard(); saveUIPrefs(); });
    document.getElementById('filterPrioridade').addEventListener('change', () => { updateDashboard(); saveUIPrefs(); });
    document.getElementById('filterResolucao').addEventListener('change', () => { updateDashboard(); saveUIPrefs(); });
    document.getElementById('searchText').addEventListener('input', () => { updateDashboard(); saveUIPrefs(); });
    document.getElementById('resetFilters').addEventListener('click', () => {
        document.getElementById('filterRelator').value = 'all';
        document.getElementById('filterSetor').value = 'all';
        document.getElementById('filterPrioridade').value = 'all';
        document.getElementById('filterResolucao').value = 'all';
        document.getElementById('searchText').value = '';
        for(let [k] of activeSectors) activeSectors.set(k, true);
        saveCurrentMonthState();
        updateDashboard();
        saveUIPrefs();
    });

    initGlobalTooltip();

    const sheetImage = document.querySelector('.import-columns-example img');
    const sheetImagePreview = document.getElementById('sheetImagePreview');
    const sheetImagePreviewClose = document.getElementById('sheetImagePreviewClose');

    function closeSheetImagePreview() {
        if (!sheetImagePreview) return;
        sheetImagePreview.classList.remove('open');
        sheetImagePreview.setAttribute('aria-hidden', 'true');
    }

    function openSheetImagePreview() {
        if (!sheetImagePreview) return;
        sheetImagePreview.classList.add('open');
        sheetImagePreview.setAttribute('aria-hidden', 'false');
    }

    if (sheetImage) sheetImage.addEventListener('click', openSheetImagePreview);
    if (sheetImagePreviewClose) sheetImagePreviewClose.addEventListener('click', closeSheetImagePreview);
    if (sheetImagePreview) {
        sheetImagePreview.addEventListener('click', event => {
            if (event.target === sheetImagePreview) closeSheetImagePreview();
        });
    }
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            closeSheetImagePreview();
            closeFaqModal();
        }
    });

    // Chamado sempre que o Supabase avisa (via Realtime) que outro usuário importou,
    // atualizou ou excluiu um mês salvo. Mantém a lista de "Meses salvos" e o formulário
    // de importação em sincronia sem precisar dar F5, sem interromper o que já está na tela.
    function handleRemoteMonthsChange() {
        updateLastUpdateDate();
        const modal = document.getElementById('savedModal');
        if (modal && modal.classList.contains('open')) {
            renderSavedMonths();
            if (typeof refreshImportAvailability === 'function') refreshImportAvailability();
        }
    }

    (async function init() {
        applyAccessState();
        const storedLastUpdate = getLastDataUpdate();
        if (!storedLastUpdate) {
            localStorage.removeItem('jira_dashboard_last_update');
        }
        showLoadingOverlay('Sincronizando com o Supabase...');
        await initSupabaseSync(handleRemoteMonthsChange);
        cleanupCorruptedSavedMonths();
        initDefaultMonths();
        updateLastUpdateDate();
        restoreUIPrefs();
        const saved = getSavedMonths();
        const keys = getSortedMonthKeys(saved); // ordem cronológica, não a ordem retornada pelo Supabase
        const prefs = getPrefs();
        const savedSelectedKeys = (Array.isArray(prefs.selectedMonthKeys) && prefs.selectedMonthKeys.length)
            ? prefs.selectedMonthKeys.filter(k => saved[k])
            : [];
        if (savedSelectedKeys.length) {
            selectedMonthKeys = new Set(savedSelectedKeys);
            loadSelectedMonths();
            restoreFilterValues();
            updateDashboard();
        } else if (keys.length) {
            const agostoKey = buildMonthKey('Agosto', '2026');
            const defaultMonthKey = keys.includes(agostoKey) ? agostoKey : keys[keys.length - 1];
            loadSavedMonth(defaultMonthKey);
            restoreFilterValues();
            updateDashboard();
        } else {
            allIssues = [];
            config.mes = '';
            config.dataInicio = '';
            config.dataFim = '';
            config.resolvedTypes = new Set();
            config.criticalPriorities = new Set(['Crítica','Gravíssima']);
            initActiveSectorsFromIssues();
            populateFilters();
            updateDashboard();
            updateHeaderFromConfig();
            document.getElementById('dataSourceText').innerHTML = 'Nenhum dado carregado — clique em "Selecionar Mês" para começar';
        }
        hideLoadingOverlay(150);
    })();
