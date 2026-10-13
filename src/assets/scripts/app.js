// app.js — ponto de entrada: liga os event listeners da UI e inicializa o dashboard

    // Em telas estreitas (onde o botão de hambúrguer aparece), os botões de ação do
    // header (tema, FAQ, selecionar mês, sair) saem do topbar e passam a aparecer
    // apenas dentro do menu lateral, junto com o restante da navegação. Move o mesmo
    // nó do DOM entre os dois lugares (em vez de duplicar os botões) para preservar
    // os ids e os listeners já ligados a eles.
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

    // -------------------- Acordeões animados (<details>) --------------------
    // Os accordions de ajuda ("Colunas necessárias...", FAQ) usam <details>/<summary>
    // nativos, que por padrão abrem/fecham o conteúdo instantaneamente. Aqui a abertura
    // nativa é interceptada e substituída por uma transição suave de altura, mantendo o
    // atributo "open" real (acessibilidade e o seletor CSS [open] continuam funcionando) —
    // só a remoção do atributo, ao fechar, é adiada até o fim da animação.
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
                    // Fechar: mede a altura atual, força reflow e anima até 0. A seta e a
                    // borda já reagem no clique (via classe), sem esperar a animação acabar.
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
                    // Abrir: já marca open=true para o conteúdo existir no layout,
                    // parte de 0 e anima até a altura real do conteúdo.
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

    function openLogoutConfirmModal() {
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
        await signOutUser();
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
