// Access.js — controla a exibição do overlay de login/dashboard com base no estado de
// autenticação (Supabase Auth). Antes este arquivo validava uma senha única fixa; agora quem
// decide se o dashboard aparece é a sessão real do usuário (ver Auth.js).

    // Mostra o overlay de login e bloqueia o scroll/interação com o dashboard atrás dele.
    // Chamada pelo listener de auth (Auth.js) sempre que não há sessão válida: ao carregar a
    // página sem login, após logout, ou se o token expirar/for revogado em outra aba.
    function lockDashboardForAuth() {
        const overlay = document.getElementById('accessOverlay');
        const shell = document.getElementById('dashboardShell');
        document.documentElement.classList.remove('auth-checking');
        if (!overlay || !shell) return;
        overlay.style.display = 'flex';
        shell.classList.add('blurred');
        lockScroll();
        const passwordField = document.getElementById('accessPassword');
        if (passwordField) passwordField.value = '';
    }

    // Libera o dashboard após um login bem-sucedido (ou sessão já existente ao carregar a
    // página). Atualiza também a dica do botão de logout com o e-mail da pessoa logada.
    function unlockDashboard(user) {
        const overlay = document.getElementById('accessOverlay');
        const shell = document.getElementById('dashboardShell');
        document.documentElement.classList.remove('auth-checking');
        if (!overlay || !shell) return;
        overlay.style.display = 'none';
        shell.classList.remove('blurred');
        unlockScroll();

        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.setAttribute('data-tip', 'Sair');
        }

        if (typeof startDashboardOnce === 'function') startDashboardOnce();
    }

    function clearDashboardCache() {
        if (!confirm('Deseja procurar uma nova atualização? (Isso irá limpar o cache da página.)')) return;
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(PREFS_KEY);
        location.reload();
    }

    // Impede que o "arrasto" (touch) vaze para o fundo da página em iOS/Android quando o
    // dedo desliza fora da área rolável do modal — só o overflow:hidden do body não é
    // suficiente para isso em touchscreens.
    function preventBackgroundTouchScroll(event) {
        if (event.target.closest('.modal, .sheet-image-preview-card, .access-card')) return;
        event.preventDefault();
    }

    // Bloqueia o scroll da página por trás de um modal/overlay. Usa "congelar" o body em
    // position:fixed (na posição atual do scroll) em vez de só overflow:hidden — overflow
    // sozinho nem sempre impede a rolagem em todos os navegadores/dispositivos (ex.: alguns
    // casos de touch em iOS), enquanto o body congelado simplesmente não tem como rolar.
    // scrollLockCount permite chamadas aninhadas (ex.: um modal aberto sobre o outro) sem
    // destravar o scroll cedo demais.
    let scrollLockCount = 0;
    let scrollLockSavedY = 0;
    function lockScroll() {
        if (scrollLockCount === 0) {
            scrollLockSavedY = window.scrollY || document.documentElement.scrollTop || 0;
            const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
            document.documentElement.style.overflow = 'hidden';
            document.documentElement.style.paddingRight = scrollBarWidth + 'px';
            document.body.style.overflow = 'hidden';
            document.body.style.position = 'fixed';
            document.body.style.top = `-${scrollLockSavedY}px`;
            document.body.style.left = '0';
            document.body.style.right = '0';
            document.body.style.width = '100%';
            document.addEventListener('touchmove', preventBackgroundTouchScroll, { passive: false });
        }
        scrollLockCount++;
    }

    function unlockScroll() {
        if (scrollLockCount === 0) return;
        scrollLockCount--;
        if (scrollLockCount > 0) return;
        document.documentElement.style.overflow = '';
        document.documentElement.style.paddingRight = '';
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        window.scrollTo(0, scrollLockSavedY);
        document.removeEventListener('touchmove', preventBackgroundTouchScroll);
    }
