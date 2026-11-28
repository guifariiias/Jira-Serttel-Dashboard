// Access.js — controla o acesso às páginas protegidas (dashboard e quadro) com base no estado de
// autenticação (Supabase Auth, ver Auth.js). Sem sessão, redireciona para a página de login
// independente (login.html); o antigo modal/overlay de login foi removido.

    // Sem sessão válida, a página protegida envia o usuário para a página de login (login.html),
    // guardando no navegador a página (e a âncora) para voltar depois do login. Chamada pelo listener
    // de auth (Auth.js) ao carregar sem login, após logout, ou se o token expirar/for revogado em
    // outra aba. O html continua em "auth-checking" (conteúdo oculto + spinner) até a navegação.
    const LOGIN_PAGE = 'login.html';
    const LOGIN_BOUNCE_KEY = 'serttel_login_bounce'; // lido por Login.js (proteção contra laço)
    let loginRedirecting = false;

    // O destino (página + âncora) é guardado no navegador em vez de ir na URL, para que o
    // endereço de login fique limpo ("login.html", sem ?next=...). Login.js lê a mesma chave.
    const LOGIN_NEXT_KEY = 'serttel_login_next';

    function buildLoginUrl() {
        // aceita /kanban, /kanban.html, /, /index... (URLs com ou sem extensão)
        const name = (location.pathname.split('/').pop() || 'index').toLowerCase().replace(/\.html$/, '');
        let target = name === 'tarefas' ? 'tarefas.html' : 'index.html';
        if (/^#[\w-]{1,40}$/.test(location.hash)) target += location.hash;
        try { localStorage.setItem(LOGIN_NEXT_KEY, JSON.stringify({ next: target, t: Date.now() })); } catch (e) { /* storage indisponível: volta para index.html */ }
        return LOGIN_PAGE;
    }

    function lockDashboardForAuth() {
        if (loginRedirecting) return;
        loginRedirecting = true;
        try {
            const now = Date.now();
            const list = JSON.parse(sessionStorage.getItem(LOGIN_BOUNCE_KEY) || '[]').filter(t => now - t < 15000);
            list.push(now);
            sessionStorage.setItem(LOGIN_BOUNCE_KEY, JSON.stringify(list));
        } catch (e) { /* storage indisponível: segue sem a proteção */ }
        location.replace(buildLoginUrl());
    }

    // Libera o dashboard após um login bem-sucedido (ou sessão já existente ao carregar a
    // página). Atualiza também a dica do botão de logout com o e-mail da pessoa logada.
    function unlockDashboard(user) {
        const shell = document.getElementById('dashboardShell');
        document.documentElement.classList.remove('auth-checking');
        if (!shell) return;
        shell.classList.remove('blurred');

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
