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
        if (typeof KanbanNotifications !== 'undefined') KanbanNotifications.stop();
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
        if (!sessionGuard.start(user)) return;
        const shell = document.getElementById('dashboardShell');
        document.documentElement.classList.remove('auth-checking');
        if (!shell) return;
        shell.classList.remove('blurred');

        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.setAttribute('data-tip', 'Sair');
        }

        if (typeof KanbanNotifications !== 'undefined') KanbanNotifications.start(user.id);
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

    const sessionGuard = (() => {
        const IDLE = 30 * 60 * 1000, MAX = 12 * 60 * 60 * 1000, WARNING = 2 * 60 * 1000;
        let key, state, timer, dialog, ending = false, lastWrite = 0;
        const read = () => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
        function save() { try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* local fallback */ } }
        function sync() {
            const other = read();
            if (other && other.start === state.start) {
                state.last = Math.max(state.last, other.last);
                state.ended = state.ended || other.ended;
            }
        }
        function deadline() { return Math.min(state.start + MAX, state.last + IDLE); }
        function close() { if (dialog?.open) dialog.close(); }
        async function end() {
            if (ending) return;
            ending = true;
            state.ended = true;
            save();
            close();
            document.documentElement.classList.add('auth-checking');
            try { await signOutUser(); } finally { lockDashboardForAuth(); }
        }
        function activity(force = false) {
            if (!state || ending) return;
            sync();
            const now = Date.now();
            if (state.ended || now >= deadline()) { void end(); return; }
            if (!force && (dialog?.open || now - lastWrite < 1000)) return;
            state.last = now;
            lastWrite = now;
            save();
        }
        function render(remaining) {
            if (!dialog) {
                dialog = document.createElement('dialog');
                dialog.id = 'sessionExpiryDialog';
                dialog.setAttribute('aria-labelledby', 'sessionExpiryTitle');
                dialog.innerHTML = '<div class="session-expiry-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l-3 3"/></svg></div><h2 id="sessionExpiryTitle">Sua sessão está prestes a expirar</h2><p id="sessionExpiryMessage"></p><div id="sessionExpiryCountdown" role="timer"></div><p class="session-expiry-caption">Tempo restante para desconexão</p><div class="session-expiry-actions"><button type="button" class="btn-cancel" id="sessionExpiryExit">Sair agora</button><button type="button" class="btn-confirm-logout" id="sessionExpiryContinue">Continuar conectado</button></div>';
                const style = document.createElement('style');
                style.textContent = '#sessionExpiryDialog{position:fixed;inset:0;margin:auto;height:fit-content;max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;width:min(720px,calc(100% - 32px));padding:28px 16px 24px;border:1px solid #414141;border-radius:17px;background:#202020;color:#e8e8e8;color-scheme:dark;text-align:center;font-family:inherit;box-shadow:0 20px 70px #0005}#sessionExpiryDialog::backdrop{background:#0009}#sessionExpiryDialog .session-expiry-icon{display:flex;justify-content:center;align-items:center;margin:0 auto 28px;width:24px;height:24px;color:#eee}#sessionExpiryDialog h2{font-size:16px;font-weight:700;line-height:1.4;margin:0 0 14px;color:inherit}#sessionExpiryDialog p{font-size:14px;line-height:1.5;margin:0;color:#ccc}#sessionExpiryCountdown{font-size:22px;line-height:1.3;font-weight:700;font-variant-numeric:tabular-nums;margin:14px 0 10px}#sessionExpiryDialog .session-expiry-caption{font-size:13px}.session-expiry-actions{display:flex;gap:11px;justify-content:center;margin-top:10px}#sessionExpiryDialog .session-expiry-actions button{flex:1;min-width:0;min-height:48px;padding:10px 12px;border-radius:8px;cursor:pointer;font:inherit;font-size:14px;font-weight:700;box-shadow:none;transform:none;color:#eee}#sessionExpiryDialog #sessionExpiryExit{background:transparent;border:1px solid #414141}#sessionExpiryDialog #sessionExpiryContinue{background:#262626;border:1px solid transparent}#sessionExpiryDialog #sessionExpiryExit:hover,#sessionExpiryDialog #sessionExpiryContinue:hover{background:#333}#sessionExpiryDialog button:focus-visible{outline:2px solid #aaa;outline-offset:2px}#sessionExpiryDialog button[hidden]{display:none!important}@media(max-width:420px){#sessionExpiryDialog{padding:24px 14px}.session-expiry-actions{flex-direction:column}}';
                document.head.append(style);
                document.body.append(dialog);
                dialog.addEventListener('cancel', e => e.preventDefault());
                dialog.querySelector('#sessionExpiryExit').onclick = () => {
                    void end();
                };
                dialog.querySelector('#sessionExpiryContinue').onclick = () => {
                    activity(true); close(); tick();
                };
            }
            const hard = state.start + MAX <= state.last + IDLE;
            dialog.querySelector('#sessionExpiryMessage').textContent = hard ? 'Você atingirá o limite máximo de 12 horas. Entre novamente para continuar.' : 'Por segurança, sua sessão será encerrada automaticamente devido à inatividade.';
            dialog.querySelector('#sessionExpiryContinue').hidden = hard;
            const seconds = Math.max(0, Math.ceil(remaining / 1000));
            dialog.querySelector('#sessionExpiryCountdown').textContent = String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
            if (!dialog.open) dialog.showModal();
        }
        function tick() {
            if (!state || ending) return;
            sync();
            const now = Date.now(), remaining = deadline() - now;
            if (state.ended || remaining <= 0) { void end(); return; }
            if (remaining <= WARNING) { render(remaining); return; }
            close();
        }
        function start(user) {
            if (!user) return false;
            if (state) return !ending;
            const signed = Date.parse(user.last_sign_in_at);
            const now = Date.now();
            const start = Number.isFinite(signed) && signed <= now ? signed : now;
            key = 'serttel_session_guard:' + user.id;
            const stored = read();
            state = stored && stored.start === start && Number.isFinite(stored.last) ? stored : { start, last: now, ended: false };
            save();
            for (const event of ['pointerdown','keydown','touchstart','scroll','pointermove']) {
                document.addEventListener(event, () => activity(), { passive: true });
            }
            window.addEventListener('storage', e => { if (e.key === key) tick(); });
            window.addEventListener('focus', tick);
            document.addEventListener('visibilitychange', tick);
            timer = setInterval(tick, 1000);
            tick();
            return !ending;
        }
        return { start };
    })();

    (() => {
        const modal = document.getElementById('logoutConfirmModal');
        if (!modal) return;
        const panel = modal.querySelector('.modal');
        const title = panel.querySelector('h2');
        title.id = 'logoutConfirmTitle';
        title.textContent = 'Confirmar saída';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-labelledby', title.id);
        const icon = document.createElement('div');
        icon.className = 'logout-confirm-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17l5-5-5-5m5 5H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg>';
        title.before(icon);
        panel.querySelector('.modal-desc').textContent = 'Tem certeza que deseja sair? Você precisará entrar novamente para acessar o sistema.';
        panel.querySelector('#logoutConfirmBtn').textContent = 'Sair agora';
        const style = document.createElement('style');
        style.textContent = '#logoutConfirmModal{background:#0009}#logoutConfirmModal.open{display:flex;align-items:center;justify-content:center}#logoutConfirmModal .modal{box-sizing:border-box;width:min(720px,calc(100% - 32px));max-width:720px;max-height:calc(100dvh - 32px);overflow:auto;margin:auto;padding:28px 16px 24px;border:1px solid #414141;border-radius:17px;background:#202020;color:#e8e8e8;text-align:center;box-shadow:0 20px 70px #0005}#logoutConfirmModal .logout-confirm-icon{display:flex;align-items:center;justify-content:center;margin:0 auto 28px;width:24px;height:24px;color:#eee}#logoutConfirmModal h2{display:block;font-size:16px;font-weight:700;line-height:1.4;margin:0 0 14px;color:#e8e8e8}#logoutConfirmModal .modal-desc{font-size:14px;line-height:1.5;margin:0;color:#ccc}#logoutConfirmModal .modal-footer{display:flex;gap:11px;justify-content:center;margin:24px 0 0;padding:0;border:0}#logoutConfirmModal .modal-footer button{flex:1;min-width:0;min-height:48px;padding:10px 12px;border-radius:8px;cursor:pointer;font:inherit;font-size:14px;font-weight:700;box-shadow:none;transform:none;color:#eee}#logoutConfirmModal .btn-cancel{background:transparent;border:1px solid #414141}#logoutConfirmModal #logoutConfirmBtn{background:#262626;border:1px solid transparent}#logoutConfirmModal .modal-footer button:hover{background:#333}#logoutConfirmModal button:focus-visible{outline:2px solid #aaa;outline-offset:2px}@media(max-width:420px){#logoutConfirmModal .modal{padding:24px 14px}#logoutConfirmModal .modal-footer{flex-direction:column}}';
        document.head.append(style);
    })();
