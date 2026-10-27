// Login.js — página de login independente (login.html).
// Reaproveita integralmente a autenticação existente: Supabase.js (cliente) e Auth.js
// (getCurrentSession, signInWithEmail, sendPasswordReset, signOutUser, translateAuthError).
// Aqui ficam apenas a interface da página, as validações de formulário e o redirecionamento
// pós-login. Não depende de modal/overlay nem de Access.js.

(function () {
    'use strict';

    const DEFAULT_NEXT = 'index.html';
    // Destinos permitidos após o login (lista fechada => sem open redirect).
    const NEXT_RE = /^(index|kanban)\.html(#[\w-]{1,40})?$/;
    const PREFS_KEY = 'jira_dashboard_prefs';          // mesma chave de tema do dashboard/kanban
    const BOUNCE_KEY = 'serttel_login_bounce';          // gravada por Access.js a cada redirecionamento ao login
    const BOUNCE_WINDOW_MS = 15000;
    const BOUNCE_LIMIT = 3;
    const RESET_COOLDOWN_S = 30;
    const MIN_PASSWORD = 6;                             // mínimo padrão do Supabase Auth
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // -------------------- Funções puras (testáveis) --------------------
    function safeNext(raw) {
        return typeof raw === 'string' && NEXT_RE.test(raw) ? raw : DEFAULT_NEXT;
    }

    function isEmail(value) {
        return EMAIL_RE.test(String(value || '').trim());
    }

    // Quantos redirecionamentos protegida -> login ocorreram na janela recente (proteção contra laço).
    function recentBounces(rawValue, now) {
        let list = [];
        try { list = JSON.parse(rawValue || '[]'); } catch (e) { list = []; }
        if (!Array.isArray(list)) return 0;
        return list.filter(t => typeof t === 'number' && now - t >= 0 && now - t < BOUNCE_WINDOW_MS).length;
    }

    function translateUpdateError(error) {
        const msg = (error && error.message) || '';
        if (/same password|different from the old/i.test(msg)) return 'A nova senha deve ser diferente da atual.';
        if (/at least|too short|weak|password should/i.test(msg)) return `A senha é muito fraca. Use pelo menos ${MIN_PASSWORD} caracteres.`;
        if (/rate limit|too many requests/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
        if (/session|jwt|expired|not authenticated|missing/i.test(msg)) return 'O link de recuperação expirou. Solicite um novo.';
        return 'Não foi possível salvar a nova senha. Tente novamente.';
    }

    const api = { safeNext, isEmail, recentBounces, translateUpdateError, DEFAULT_NEXT, MIN_PASSWORD };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    // -------------------- Interface --------------------
    const $ = id => document.getElementById(id);
    const next = safeNext(new URLSearchParams(location.search).get('next'));
    let redirecting = false;
    let recoveryMode = false;

    function reveal() { document.documentElement.classList.remove('auth-checking'); }

    function goNext() {
        if (redirecting) return;
        redirecting = true;
        try { sessionStorage.removeItem(BOUNCE_KEY); } catch (e) { /* ignore */ }
        location.replace(next);
    }

    function showMessage(el, type, text) {
        el.className = 'lg-alert' + (type ? ` lg-alert-${type}` : '');
        el.textContent = text || '';
        el.hidden = !text;
    }

    function setBusy(button, busy, busyLabel) {
        const label = button.querySelector('.lg-btn-label');
        if (busy) {
            button.dataset.label = label.textContent;
            label.textContent = busyLabel;
        } else if (button.dataset.label) {
            label.textContent = button.dataset.label;
        }
        button.disabled = busy;
        button.classList.toggle('is-loading', busy);
        button.setAttribute('aria-busy', String(busy));
    }

    function markInvalid(input, invalid) {
        if (invalid) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }

    function showView(name) {
        const views = { login: $('viewLogin'), forgot: $('viewForgot'), reset: $('viewReset') };
        Object.keys(views).forEach(key => { views[key].hidden = key !== name; });
        const focusTarget = { login: 'loginEmail', forgot: 'forgotEmail', reset: 'resetPassword' }[name];
        const el = $(focusTarget);
        if (el && !document.documentElement.classList.contains('auth-checking')) el.focus({ preventScroll: true });
    }

    function cleanUrlHash() {
        if (location.hash && window.history && history.replaceState) {
            history.replaceState(null, '', location.pathname + location.search);
        }
    }

    // -------------------- Tema (mesma preferência do dashboard) --------------------
    function readPrefs() {
        try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function applyTheme(isDark) {
        document.body.classList.toggle('theme-dark', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        const btn = $('themeToggle');
        btn.setAttribute('aria-pressed', String(isDark));
        btn.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
        $('themeToggleIcon').className = isDark ? 'fas fa-sun' : 'fas fa-moon';
    }
    function toggleTheme() {
        const isDark = !document.body.classList.contains('theme-dark');
        const prefs = readPrefs();
        prefs.theme = isDark ? 'dark' : 'light';
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
        applyTheme(isDark);
    }

    // -------------------- Entrar --------------------
    async function onLoginSubmit(event) {
        event.preventDefault();
        const msg = $('loginMsg'), emailEl = $('loginEmail'), passEl = $('loginPassword'), btn = $('loginSubmit');
        showMessage(msg, '', '');
        markInvalid(emailEl, false); markInvalid(passEl, false);

        const email = emailEl.value.trim();
        const password = passEl.value;
        if (!email) { markInvalid(emailEl, true); showMessage(msg, 'error', 'Informe seu e-mail.'); emailEl.focus(); return; }
        if (!isEmail(email)) { markInvalid(emailEl, true); showMessage(msg, 'error', 'Informe um e-mail válido.'); emailEl.focus(); return; }
        if (!password) { markInvalid(passEl, true); showMessage(msg, 'error', 'Informe sua senha.'); passEl.focus(); return; }

        setBusy(btn, true, 'Entrando...');
        const result = await signInWithEmail(email, password);
        if (!result.ok) {
            setBusy(btn, false);
            showMessage(msg, 'error', result.error);
            passEl.value = '';
            passEl.focus();
            return;
        }
        showMessage(msg, 'success', 'Login realizado. Redirecionando...');
        goNext(); // o botão permanece em "Entrando..." até a navegação
    }

    // -------------------- Recuperar senha --------------------
    let cooldownTimer = null;
    function startCooldown(btn) {
        let left = RESET_COOLDOWN_S;
        const label = btn.querySelector('.lg-btn-label');
        btn.disabled = true;
        const tick = () => {
            if (left <= 0) {
                clearInterval(cooldownTimer); cooldownTimer = null;
                btn.disabled = false; label.textContent = btn.dataset.label || 'Enviar link de recuperação';
                return;
            }
            label.textContent = `Reenviar em ${left}s`;
            left -= 1;
        };
        tick();
        cooldownTimer = setInterval(tick, 1000);
    }

    async function onForgotSubmit(event) {
        event.preventDefault();
        const msg = $('forgotMsg'), emailEl = $('forgotEmail'), btn = $('forgotSubmit');
        showMessage(msg, '', ''); markInvalid(emailEl, false);
        const email = emailEl.value.trim();
        if (!email || !isEmail(email)) {
            markInvalid(emailEl, true);
            showMessage(msg, 'error', email ? 'Informe um e-mail válido.' : 'Informe seu e-mail.');
            emailEl.focus();
            return;
        }
        setBusy(btn, true, 'Enviando...');
        const result = await sendPasswordReset(email);
        setBusy(btn, false);
        if (!result.ok) { showMessage(msg, 'error', result.error); return; }
        // Mensagem neutra: não revela se o e-mail existe.
        showMessage(msg, 'success', 'Se o e-mail estiver cadastrado, você receberá em instantes um link para redefinir a senha. Verifique também a caixa de spam.');
        btn.dataset.label = 'Enviar link de recuperação';
        startCooldown(btn);
    }

    // -------------------- Nova senha (retorno do link do e-mail) --------------------
    function enterRecovery() {
        recoveryMode = true;
        showMessage($('resetMsg'), 'info', 'Link validado. Defina sua nova senha abaixo.');
        showView('reset');
        reveal();
    }

    async function onResetSubmit(event) {
        event.preventDefault();
        const msg = $('resetMsg'), passEl = $('resetPassword'), confirmEl = $('resetConfirm'), btn = $('resetSubmit');
        showMessage(msg, '', ''); markInvalid(passEl, false); markInvalid(confirmEl, false);

        const password = passEl.value;
        if (password.length < MIN_PASSWORD) {
            markInvalid(passEl, true); showMessage(msg, 'error', `A senha deve ter pelo menos ${MIN_PASSWORD} caracteres.`); passEl.focus(); return;
        }
        if (password !== confirmEl.value) {
            markInvalid(confirmEl, true); showMessage(msg, 'error', 'As senhas não coincidem.'); confirmEl.focus(); return;
        }

        const client = getAuthClient();
        if (!client) { showMessage(msg, 'error', 'Supabase não configurado. Contate o administrador.'); return; }
        setBusy(btn, true, 'Salvando...');
        try {
            const session = await getCurrentSession();
            if (!session) throw new Error('missing session');
            const { error } = await client.auth.updateUser({ password });
            if (error) throw error;
        } catch (err) {
            setBusy(btn, false);
            showMessage(msg, 'error', translateUpdateError(err));
            return;
        }
        cleanUrlHash();
        showMessage(msg, 'success', 'Senha atualizada com sucesso. Redirecionando...');
        setTimeout(goNext, 900);
    }

    async function leaveRecovery() {
        recoveryMode = false;
        await signOutUser(); // a sessão de recuperação não deve ficar ativa sem a troca de senha
        cleanUrlHash();
        showMessage($('resetMsg'), '', '');
        showView('login');
    }

    // -------------------- Inicialização --------------------
    function bindUi() {
        $('lgYear').textContent = String(new Date().getFullYear());
        applyTheme(document.body.classList.contains('theme-dark'));
        $('themeToggle').addEventListener('click', toggleTheme);

        $('loginForm').addEventListener('submit', onLoginSubmit);
        $('forgotForm').addEventListener('submit', onForgotSubmit);
        $('resetForm').addEventListener('submit', onResetSubmit);

        $('goForgot').addEventListener('click', () => {
            $('forgotEmail').value = $('loginEmail').value.trim();
            showMessage($('forgotMsg'), '', '');
            showView('forgot');
        });
        $('backToLogin').addEventListener('click', () => { showMessage($('loginMsg'), '', ''); showView('login'); });
        $('resetBack').addEventListener('click', leaveRecovery);

        document.querySelectorAll('.lg-eye').forEach(button => {
            button.addEventListener('click', () => {
                const input = $(button.dataset.target);
                const show = input.type === 'password';
                input.type = show ? 'text' : 'password';
                button.setAttribute('aria-pressed', String(show));
                button.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
                button.firstElementChild.className = show ? 'fas fa-eye-slash' : 'fas fa-eye';
                input.focus();
            });
        });

        const pass = $('loginPassword');
        const caps = e => { $('loginCaps').hidden = !(e.getModifierState && e.getModifierState('CapsLock')); };
        pass.addEventListener('keydown', caps);
        pass.addEventListener('keyup', caps);
        pass.addEventListener('blur', () => { $('loginCaps').hidden = true; });
    }

    async function init() {
        bindUi();

        if (!isAuthConfigured()) {
            showMessage($('loginMsg'), 'error', 'Supabase não configurado. Contate o administrador.');
            reveal();
            return;
        }

        // Retorno do link de recuperação (ou link expirado) chega no hash da URL.
        const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
        const client = getAuthClient();
        client.auth.onAuthStateChange(event => { if (event === 'PASSWORD_RECOVERY') enterRecovery(); });

        if (hash.get('error') || hash.get('error_code')) {
            cleanUrlHash();
            showView('forgot');
            showMessage($('forgotMsg'), 'error', 'O link de recuperação expirou ou é inválido. Informe seu e-mail para receber um novo.');
            reveal();
            return;
        }
        if (hash.get('type') === 'recovery' && hash.get('access_token')) {
            enterRecovery();
            return;
        }

        // Sessão já ativa: vai direto ao destino — exceto se as páginas protegidas estiverem
        // devolvendo o usuário para cá em sequência (proteção contra laço de redirecionamento).
        const session = await getCurrentSession();
        if (recoveryMode) return;
        let bounces = 0;
        try { bounces = recentBounces(sessionStorage.getItem(BOUNCE_KEY), Date.now()); } catch (e) { /* ignore */ }
        if (session && bounces < BOUNCE_LIMIT) { goNext(); return; }
        if (session) {
            try { sessionStorage.removeItem(BOUNCE_KEY); } catch (e) { /* ignore */ }
            showMessage($('loginMsg'), 'info', 'Não foi possível confirmar sua sessão automaticamente. Entre novamente.');
            await signOutUser();
        }
        reveal();
        showView('login');
    }

    init();
})();
