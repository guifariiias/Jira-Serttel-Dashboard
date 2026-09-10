// app.js — ponto de entrada: liga os event listeners da UI e inicializa o dashboard

    document.getElementById('accessForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        const email = document.getElementById('accessEmail').value.trim();
        const password = document.getElementById('accessPassword').value;
        const errorEl = document.getElementById('accessError');
        const submitBtn = document.getElementById('accessSubmitBtn');

        errorEl.textContent = '';
        submitBtn.disabled = true;
        submitBtn.textContent = 'Entrando...';

        const result = await signInWithEmail(email, password);

        submitBtn.disabled = false;
        submitBtn.textContent = 'Entrar';

        if (!result.ok) {
            errorEl.textContent = result.error;
            document.getElementById('accessPassword').value = '';
            document.getElementById('accessPassword').focus();
            return;
        }
        // onAuthStateChange (Auth.js) também chama unlockDashboard ao detectar o SIGNED_IN;
        // chamamos aqui também para a UI reagir imediatamente, sem esperar o evento.
        unlockDashboard(result.user);
    });

    document.getElementById('logoutBtn').addEventListener('click', async function () {
        await signOutUser();
        // onAuthStateChange (SIGNED_OUT) chama lockDashboardForAuth() automaticamente.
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
        const modal = document.getElementById('savedModal');
        if (modal && modal.classList.contains('open')) {
            renderSavedMonths();
            if (typeof refreshImportAvailability === 'function') refreshImportAvailability();
        }
    }

    // Carrega os dados do dashboard (Supabase + meses salvos). Só é chamada depois que o
    // login é confirmado (sessão existente ao abrir a página, ou logo após um signInWithEmail
    // bem-sucedido) — nunca antes disso, para não bater no Supabase sem usuário autenticado.
    let dashboardStarted = false;
    async function startDashboardOnce() {
        if (dashboardStarted) return;
        dashboardStarted = true;

        showLoadingOverlay('Sincronizando com o Supabase...');
        await initSupabaseSync(handleRemoteMonthsChange);
        cleanupCorruptedSavedMonths();
        initDefaultMonths();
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
    }

    // Ponto de entrada: decide, com base na sessão do Supabase Auth, se mostra a tela de
    // login ou libera o dashboard direto (sessão já persistida de uma visita anterior).
    (async function init() {
        initAuthListener();
        const session = await getCurrentSession();
        if (session) {
            unlockDashboard(session.user);
        } else {
            lockDashboardForAuth();
        }
    })();
