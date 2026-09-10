// Access.js — controla a exibição do overlay de login/dashboard com base no estado de
// autenticação (Supabase Auth). Antes este arquivo validava uma senha única fixa; agora quem
// decide se o dashboard aparece é a sessão real do usuário (ver Auth.js).

    // Mostra o overlay de login e bloqueia o scroll/interação com o dashboard atrás dele.
    // Chamada pelo listener de auth (Auth.js) sempre que não há sessão válida: ao carregar a
    // página sem login, após logout, ou se o token expirar/for revogado em outra aba.
    function lockDashboardForAuth() {
        const overlay = document.getElementById('accessOverlay');
        const shell = document.getElementById('dashboardShell');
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

    function lockScroll() {
        const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
        document.documentElement.style.overflow = 'hidden';
        document.documentElement.style.paddingRight = scrollBarWidth + 'px';
        document.body.style.overflow = 'hidden';
    }

    function unlockScroll() {
        document.documentElement.style.overflow = '';
        document.documentElement.style.paddingRight = '';
        document.body.style.overflow = '';
    }
