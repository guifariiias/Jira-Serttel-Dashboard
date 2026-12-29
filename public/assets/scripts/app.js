
    const HEADER_ACTIONS_MOBILE_QUERY = '(max-width: 1100px)';
    function relocateHeaderActions() {
        const actions = document.getElementById('topbarActions');
        const mobileSlot = document.getElementById('sidebarMobileActions');
        const topbar = document.querySelector('.topbar');
        if (!actions || !mobileSlot || !topbar) return;
        const isMobile = window.matchMedia(HEADER_ACTIONS_MOBILE_QUERY).matches;
        if (isMobile) {
            if (actions.parentElement !== mobileSlot) mobileSlot.appendChild(actions);
            mobileSlot.classList.add('filled');
        } else {
            if (actions.parentElement !== topbar) topbar.appendChild(actions);
            mobileSlot.classList.remove('filled');
        }
    }
    relocateHeaderActions();
    if (window.matchMedia(HEADER_ACTIONS_MOBILE_QUERY).addEventListener) {
        window.matchMedia(HEADER_ACTIONS_MOBILE_QUERY).addEventListener('change', relocateHeaderActions);
    } else {
        window.addEventListener('resize', relocateHeaderActions);
    }

    function initAnimatedDetails(selector) {
        document.querySelectorAll(selector).forEach(details => {
            const summary = details.querySelector(':scope > summary');
            const body = details.querySelector(':scope > summary + div');
            if (!summary || !body || details.dataset.animBound) return;
            details.dataset.animBound = '1';

            summary.addEventListener('click', (event) => {
                event.preventDefault();
                if (details.classList.contains('anim-busy')) return;
                details.classList.add('anim-busy');

                let done = false;
                if (details.open) {
                    details.classList.add('details-collapsing');
                    const finish = () => { details.open = false; body.style.height = ''; details.classList.remove('anim-busy', 'details-collapsing'); };
                    const onEnd = (e) => {
                        if (e && e.propertyName && e.propertyName !== 'height') return;
                        if (done) return;
                        done = true;
                        body.removeEventListener('transitionend', onEnd);
                        finish();
                    };
                    body.style.height = body.scrollHeight + 'px';
                    void body.offsetHeight;
                    body.style.height = '0px';
                    body.addEventListener('transitionend', onEnd);
                    setTimeout(() => { if (!done) { done = true; finish(); } }, 320);
                } else {
                    details.open = true;
                    const finish = () => { body.style.height = ''; details.classList.remove('anim-busy'); };
                    const onEnd = (e) => {
                        if (e && e.propertyName && e.propertyName !== 'height') return;
                        if (done) return;
                        done = true;
                        body.removeEventListener('transitionend', onEnd);
                        finish();
                    };
                    body.style.height = '0px';
                    void body.offsetHeight;
                    body.style.height = body.scrollHeight + 'px';
                    body.addEventListener('transitionend', onEnd);
                    setTimeout(() => { if (!done) { done = true; finish(); } }, 320);
                }
            });
        });
    }
    initAnimatedDetails('.import-columns-help, .faq-item');

    function openLogoutConfirmModal() {
        document.getElementById('logoutAllDevices').checked = false;
        const modal = document.getElementById('logoutConfirmModal');
        if (modal) modal.classList.add('open');
    }

    function closeLogoutConfirmModal() {
        const modal = document.getElementById('logoutConfirmModal');
        if (modal) modal.classList.remove('open');
    }

    document.getElementById('logoutBtn').addEventListener('click', openLogoutConfirmModal);
    document.getElementById('logoutConfirmBtn')?.addEventListener('click', async function () {
        const btn = document.getElementById('logoutConfirmBtn');
        if (!btn || btn.disabled) return;
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saindo...';
        closeLogoutConfirmModal();
        await signOutUser(document.getElementById('logoutAllDevices').checked);
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-right-from-bracket"></i> Sair';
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
            closeLogoutConfirmModal();
        }
    });

    function handleRemoteMonthsChange(key) {
        if (selectedMonthKeys.has(key)) {
            if (document.getElementById('editTicketModal')?.classList.contains('open')) {
                monthNotice('O mês mudou durante sua edição. Seu formulário foi preservado.');
            } else if (monthCache[key]) loadSelectedMonths();
            else monthNotice('Um mês desta visão foi excluído. Atualize para recarregar o painel.');
        }
        const modal = document.getElementById('savedModal');
        if (modal && modal.classList.contains('open')) {
            renderSavedMonths();
            if (typeof refreshImportAvailability === 'function') refreshImportAvailability();
        }
    }

    let dashboardStarted = false;
    async function startDashboardOnce() {
        if (dashboardStarted) return;
        dashboardStarted = true;

        showLoadingOverlay('Sincronizando com o Supabase...');
        try {
            await initSupabaseSync(handleRemoteMonthsChange);
        } catch {
            dashboardRole = 'none';
            hideLoadingOverlay();
            monthNotice('Não foi possível acessar os chamados. Confira a conexão e as permissões da conta.');
            return;
        }
        restoreUIPrefs();
        const saved = getSavedMonths();
        const keys = getSortedMonthKeys(saved);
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
            const novembroKey = buildMonthKey('Novembro', '2026');
            const defaultMonthKey = keys.includes(novembroKey) ? novembroKey : keys[keys.length - 1];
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
            document.getElementById('dataSourceText').textContent = 'Selecione um mês';
        }
        hideLoadingOverlay(150);
    }


    (async function init() {
        initAuthListener();
        const session = await getCurrentSession();
        if (session) {
            unlockDashboard(session.user);
        } else {
            lockDashboardForAuth();
        }
    })();
