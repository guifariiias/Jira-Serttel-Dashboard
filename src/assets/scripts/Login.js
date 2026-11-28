// Login.js — página de login independente (login.html).
// Forma principal de entrar: e-mail + senha. O link de acesso por e-mail (sem senha) está
// DESLIGADO temporariamente (MAGIC_LINK_ENABLED = false); para reativar, basta mudar para true. Depende de Supabase.js
// (cliente) e Auth.js (getCurrentSession, sendMagicLink, signInWithEmail, signOutUser).
// Aqui ficam apenas a interface da página, as validações de formulário e o redirecionamento
// pós-login. Não depende de modal/overlay nem de Access.js.

(function () {
    'use strict';

    // Interruptor temporário do login por link (sem senha). false = só e-mail + senha.
    const MAGIC_LINK_ENABLED = false;
    const DEFAULT_NEXT = 'index.html';
    // Destinos permitidos após o login (lista fechada => sem open redirect).
    const NEXT_RE = /^(index|tarefas)\.html(#[\w-]{1,40})?$/;
    const PREFS_KEY = 'jira_dashboard_prefs';          // mesma chave de tema do dashboard/kanban
    const BOUNCE_KEY = 'serttel_login_bounce';          // gravada por Access.js a cada redirecionamento ao login
    const BOUNCE_WINDOW_MS = 15000;
    const BOUNCE_LIMIT = 3;
    const NEXT_KEY = 'serttel_login_next';             // destino guardado para o retorno do link mágico (nova aba)
    const NEXT_TTL_MS = 60 * 60 * 1000;
    const RESEND_COOLDOWN_S = 30;
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // -------------------- Funções puras (testáveis) --------------------
    function safeNext(raw) {
        return typeof raw === 'string' && NEXT_RE.test(raw) ? raw : DEFAULT_NEXT;
    }

    // Destino guardado antes de enviar o link; só vale por 1 h e sempre passa por safeNext().
    function readStoredNext(rawValue, now) {
        try {
            const v = JSON.parse(rawValue || 'null');
            if (v && typeof v.t === 'number' && now - v.t >= 0 && now - v.t < NEXT_TTL_MS) return safeNext(v.next);
        } catch (e) { /* ignore */ }
        return DEFAULT_NEXT;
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

    // Caps Lock ligado? Lê o estado do modificador em eventos de teclado/mouse.
    function isCapsLockOn(event) {
        return Boolean(event && typeof event.getModifierState === 'function' && event.getModifierState('CapsLock'));
    }

    const api = { safeNext, isEmail, readStoredNext, recentBounces, isCapsLockOn, DEFAULT_NEXT };
    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    // -------------------- Interface --------------------
    const $ = id => document.getElementById(id);
    let next = DEFAULT_NEXT; // definido em init(): ?next= da URL, ou o destino guardado ao voltar pelo link do e-mail
    let redirecting = false;

    function reveal() { document.documentElement.classList.remove('auth-checking'); }

    function goNext() {
        if (redirecting) return;
        redirecting = true;
        try { sessionStorage.removeItem(BOUNCE_KEY); localStorage.removeItem(NEXT_KEY); } catch (e) { /* ignore */ }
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

    // Alterna entre "link de acesso" (magic) e "e-mail + senha" (login).
    function showView(name) {
        if (!MAGIC_LINK_ENABLED) name = 'login';
        const magic = $('viewMagic'), login = $('viewLogin');
        magic.hidden = name !== 'magic';
        login.hidden = name !== 'login';
        if (document.documentElement.classList.contains('auth-checking')) return;
        const el = name === 'login' ? ($('loginEmail').value ? $('loginPassword') : $('loginEmail')) : $('magicEmail');
        if (el) el.focus({ preventScroll: true });
    }

    // Deixa o endereço limpo: tira o hash (tokens do link do e-mail) e qualquer ?query.
    function cleanUrlHash() {
        if ((location.hash || location.search) && window.history && history.replaceState) {
            history.replaceState(null, '', location.pathname);
        }
    }

    // Tira só a ?query (ex.: links antigos com ?next=), preservando o hash, que o Supabase ainda
    // pode estar processando.
    function cleanUrlQuery() {
        if (location.search && window.history && history.replaceState) {
            history.replaceState(null, '', location.pathname + location.hash);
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

    // -------------------- Cooldown de reenvio --------------------
    function startCooldown(btn, defaultLabel) {
        let left = RESEND_COOLDOWN_S;
        const label = btn.querySelector('.lg-btn-label');
        clearInterval(btn._cooldown);
        btn.disabled = true;
        const tick = () => {
            if (left <= 0) {
                clearInterval(btn._cooldown);
                btn.disabled = false; label.textContent = btn.dataset.label || defaultLabel;
                return;
            }
            label.textContent = `Reenviar em ${left}s`;
            left -= 1;
        };
        tick();
        btn._cooldown = setInterval(tick, 1000);
    }

    // -------------------- Link de acesso (sem senha) --------------------
    function storeNext() {
        try { localStorage.setItem(NEXT_KEY, JSON.stringify({ next, t: Date.now() })); } catch (e) { /* ignore */ }
    }

    function showMagicSent(email) {
        $('magicSentEmail').textContent = email;
        $('magicForm').hidden = true;
        $('magicAlt').hidden = true;
        $('magicSent').hidden = false;
        const resend = $('magicResend');
        resend.dataset.label = 'Reenviar link';
        startCooldown(resend, 'Reenviar link');
    }

    async function requestMagicLink(email, button, busyLabel) {
        setBusy(button, true, busyLabel);
        storeNext();
        const result = await sendMagicLink(email);
        setBusy(button, false);
        return result;
    }

    async function onMagicSubmit(event) {
        event.preventDefault();
        const msg = $('magicMsg'), emailEl = $('magicEmail');
        showMessage(msg, '', ''); markInvalid(emailEl, false);
        const email = emailEl.value.trim();
        if (!email || !isEmail(email)) {
            markInvalid(emailEl, true);
            showMessage(msg, 'error', email ? 'Informe um e-mail válido.' : 'Informe seu e-mail.');
            emailEl.focus();
            return;
        }
        const result = await requestMagicLink(email, $('magicSubmit'), 'Enviando...');
        if (!result.ok) {
            // e-mail não cadastrado (ou outro erro): avisa em vez de mostrar "Verifique seu e-mail"
            markInvalid(emailEl, true);
            showMessage(msg, 'error', result.error);
            emailEl.focus();
            return;
        }
        showMagicSent(email);
    }

    async function onMagicResend() {
        const msg = $('magicMsg');
        showMessage(msg, '', '');
        const result = await requestMagicLink($('magicEmail').value.trim(), $('magicResend'), 'Enviando...');
        if (!result.ok) { showMessage(msg, 'error', result.error); $('magicResend').disabled = false; return; }
        startCooldown($('magicResend'), 'Reenviar link');
    }

    function resetMagicView() {
        $('magicSent').hidden = true;
        $('magicForm').hidden = false;
        $('magicAlt').hidden = false;
        showMessage($('magicMsg'), '', '');
        markInvalid($('magicEmail'), false);
    }

    // -------------------- E-mail + senha --------------------
    async function onLoginSubmit(event) {
        event.preventDefault();
        const msg = $('loginMsg'), emailEl = $('loginEmail'), passEl = $('loginPassword');
        showMessage(msg, '', ''); markInvalid(emailEl, false); markInvalid(passEl, false);
        const email = emailEl.value.trim(), password = passEl.value;
        if (!email || !isEmail(email)) {
            markInvalid(emailEl, true);
            showMessage(msg, 'error', email ? 'Informe um e-mail válido.' : 'Informe seu e-mail.');
            emailEl.focus();
            return;
        }
        if (!password) {
            markInvalid(passEl, true);
            showMessage(msg, 'error', 'Informe sua senha.');
            passEl.focus();
            return;
        }
        const button = $('loginSubmit');
        setBusy(button, true, 'Entrando...');
        const result = await signInWithEmail(email, password);
        if (result.ok) { goNext(); return; }   // mantém o botão ocupado até o redirecionamento
        setBusy(button, false);
        passEl.value = '';
        markInvalid(emailEl, true); markInvalid(passEl, true);
        showMessage(msg, 'error', result.error);
        passEl.focus();
    }

    // Olho: abrir é só CSS (aria-pressed). Fechar é uma sequência em JS: a pupila volta ao centro e a pálpebra
    // desce de verdade — o contorno do olho vira a curva do olho fechado e o recorte da pupila acompanha.
    // Pontos de controle (13 pontos = 4 curvas de Bézier): iguais ao <path> do login.html no estado aberto.
    const EYE_OPEN = [[1.5, 12], [4.5, 6.5], [8, 4.5], [12, 4.5], [16, 4.5], [19.5, 6.5], [22.5, 12], [19.5, 17.5], [16, 19.5], [12, 19.5], [8, 19.5], [4.5, 17.5], [1.5, 12]];
    // Fechado: as duas pálpebras coincidem na curva do olho fechado (M2 10.5 C5 15.5 8.5 17 12 17 S19 15.5 22 10.5).
    const EYE_SHUT = [[2, 10.5], [5, 15.5], [8.5, 17], [12, 17], [15.5, 17], [19, 15.5], [22, 10.5], [19, 15.5], [15.5, 17], [12, 17], [8.5, 17], [5, 15.5], [2, 10.5]];
    const EYE_PUPIL_RETURN_MS = 300;   // tempo da pupila voltando ao centro (igual ao CSS lg-look-back)
    const EYE_LID_DELAY_MS = 220;      // a pálpebra começa a descer quando a pupila já quase chegou ao centro
    const EYE_LID_MS = 380;
    let eyeClose = null;               // { raf, timer } enquanto o olho está fechando

    function eyePathD(t) {
        const pts = EYE_OPEN.map((p, i) => [p[0] + (EYE_SHUT[i][0] - p[0]) * t, p[1] + (EYE_SHUT[i][1] - p[1]) * t]);
        const f = p => p[0].toFixed(3) + ' ' + p[1].toFixed(3);
        return 'M' + f(pts[0]) + 'C' + f(pts[1]) + ' ' + f(pts[2]) + ' ' + f(pts[3]) +
            'C' + f(pts[4]) + ' ' + f(pts[5]) + ' ' + f(pts[6]) +
            'C' + f(pts[7]) + ' ' + f(pts[8]) + ' ' + f(pts[9]) +
            'C' + f(pts[10]) + ' ' + f(pts[11]) + ' ' + f(pts[12]) + 'Z';
    }
    function setEyeShape(btn, t) {
        const d = eyePathD(t);
        const outline = btn.querySelector('.lg-eye-outline'), clip = btn.querySelector('#lgEyeClip path');
        if (outline) outline.setAttribute('d', d);
        if (clip) clip.setAttribute('d', d);
    }
    const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const prefersReducedMotion = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function cancelEyeClose(btn) {
        if (!eyeClose) return;
        cancelAnimationFrame(eyeClose.raf);
        clearTimeout(eyeClose.timer);
        eyeClose = null;
        setEyeShape(btn, 0);
        btn.classList.remove('is-closing');
    }

    function closeEye(btn) {
        if (eyeClose) return;
        const reduced = prefersReducedMotion();
        const look = btn.querySelector('.lg-look');
        // a pupila volta ao centro a partir de onde estiver (mesmo se o clique vier no meio do olhar inicial)
        const m = look && window.DOMMatrix ? new DOMMatrix(getComputedStyle(look).transform === 'none' ? 'matrix(1,0,0,1,0,0)' : getComputedStyle(look).transform) : null;
        btn.style.setProperty('--lg-from-x', (m ? m.e : -3.3).toFixed(2) + 'px');
        btn.style.setProperty('--lg-from-y', (m ? m.f : 0.5).toFixed(2) + 'px');
        btn.classList.remove('is-reading', 'is-settle');
        btn.classList.add('is-closing');

        const lidDelay = reduced ? EYE_PUPIL_RETURN_MS : EYE_LID_DELAY_MS;
        const lidMs = reduced ? 160 : EYE_LID_MS;
        const state = eyeClose = { raf: 0, timer: 0 };
        state.timer = setTimeout(() => {
            const t0 = performance.now();
            (function frame(now) {
                if (eyeClose !== state) return;
                const k = Math.min(1, (now - t0) / lidMs);
                setEyeShape(btn, reduced ? k : easeInOut(k));
                if (k < 1) { state.raf = requestAnimationFrame(frame); return; }
                finishEyeClose(btn, reduced);
            })(t0);
        }, lidDelay);
    }

    function finishEyeClose(btn, reduced) {
        eyeClose = null;
        // troca sem transição: o olho fechado entra exatamente onde a pálpebra parou
        btn.classList.add('is-swap');
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('is-closing');
        void btn.offsetWidth;
        btn.classList.remove('is-swap');
        setEyeShape(btn, 0);                         // já escondido; deixa pronto para abrir de novo
        if (reduced) return;
        btn.classList.add('is-settle');
        setTimeout(() => btn.classList.remove('is-settle'), 380);
    }

    function toggleEye() {
        const input = $('loginPassword'), btn = $('loginEye');
        const show = input.type === 'password';
        const start = input.selectionStart, end = input.selectionEnd;   // preserva o cursor
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
        if (show) {
            cancelEyeClose(btn);                     // reabrir no meio do fechamento
            btn.classList.remove('is-settle');
            btn.setAttribute('aria-pressed', 'true');
        } else {
            closeEye(btn);                           // aria-pressed vira false só no fim da animação
        }
        input.focus({ preventScroll: true });
        try { input.setSelectionRange(start, end); } catch (e) { /* ignore */ }
    }

    // Com a senha visível o olho fica olhando para ela; a cada tecla ele "lê" um pouquinho.
    function bindEyeReading() {
        const input = $('loginPassword'), btn = $('loginEye');
        input.addEventListener('input', () => {
            if (btn.getAttribute('aria-pressed') !== 'true' || btn.classList.contains('is-closing')) return;
            btn.classList.remove('is-reading');
            void btn.offsetWidth;                       // reinicia a animação
            btn.classList.add('is-reading');
        });
        btn.addEventListener('animationend', event => {
            if (event.animationName === 'lg-read') btn.classList.remove('is-reading');
        });
    }

    // Aviso de Caps Lock no campo de senha (visual + anúncio para leitores de tela).
    function bindCapsLock() {
        const input = $('loginPassword'), field = $('loginPwField'), live = $('loginCapsLive');
        let on = false;
        function setCaps(next) {
            if (next === on) return;
            on = next;
            field.classList.toggle('is-caps', on);
            live.textContent = on ? 'Caps Lock ativado' : '';
        }
        const read = event => setCaps(isCapsLockOn(event));
        input.addEventListener('keydown', read);
        input.addEventListener('keyup', read);
        input.addEventListener('mousedown', read);
        input.addEventListener('blur', () => setCaps(false));
    }

    function openPasswordView() {
        $('loginEmail').value = $('magicEmail').value.trim();   // reaproveita o e-mail já digitado
        showMessage($('loginMsg'), '', '');
        showView('login');
    }

    function openMagicView() {
        $('magicEmail').value = $('loginEmail').value.trim();
        resetMagicView();
        showView('magic');
    }

    // Caixa de aviso da tela principal (a de senha enquanto o link estiver desligado).
    function primaryMsg() { return MAGIC_LINK_ENABLED ? $('magicMsg') : $('loginMsg'); }

    // -------------------- Inicialização --------------------
    function bindUi() {
        $('lgYear').textContent = String(new Date().getFullYear());
        applyTheme(document.body.classList.contains('theme-dark'));
        $('themeToggle').addEventListener('click', toggleTheme);

        $('magicForm').addEventListener('submit', onMagicSubmit);
        $('magicResend').addEventListener('click', onMagicResend);
        $('magicChange').addEventListener('click', () => { resetMagicView(); $('magicEmail').focus(); });
        $('goPassword').addEventListener('click', openPasswordView);
        $('goMagic').addEventListener('click', openMagicView);
        $('loginForm').addEventListener('submit', onLoginSubmit);
        $('loginEye').addEventListener('click', toggleEye);
        $('loginEye').addEventListener('mousedown', event => event.preventDefault());   // não tira o foco do campo
        bindEyeReading();
        bindCapsLock();

        if (MAGIC_LINK_ENABLED) {
            $('loginTitle').textContent = 'Entrar com senha';
            $('viewMagic').hidden = false;
            $('viewLogin').hidden = true;
        } else {
            // Link de acesso desligado: sem alternância entre as duas telas.
            $('goMagic').hidden = true;
            $('viewMagic').hidden = true;
            $('viewLogin').hidden = false;
        }
    }

    async function init() {
        bindUi();

        if (!isAuthConfigured()) {
            showMessage($('magicMsg'), 'error', 'Supabase não configurado. Contate o administrador.');
            showMessage($('loginMsg'), 'error', 'Supabase não configurado. Contate o administrador.');
            reveal();
            return;
        }

        // Retorno do link do e-mail (ou link expirado) chega no hash da URL.
        const hash = new URLSearchParams(location.hash.replace(/^#/, ''));

        const qsNext = new URLSearchParams(location.search).get('next');
        const returningFromLink = Boolean(hash.get('access_token'));
        // Destino: ?next= (links antigos) ou o guardado por Access.js ao redirecionar para o login.
        if (qsNext) next = safeNext(qsNext);
        else { try { next = readStoredNext(localStorage.getItem(NEXT_KEY), Date.now()); } catch (e) { /* ignore */ } }
        cleanUrlQuery();

        if (hash.get('error') || hash.get('error_code')) {
            cleanUrlHash();
            showView('magic');
            showMessage(primaryMsg(), 'error', MAGIC_LINK_ENABLED
                ? 'O link expirou, já foi usado ou é inválido. Solicite um novo link de acesso.'
                : 'O link de acesso está desativado no momento. Entre com seu e-mail e senha.');
            reveal();
            return;
        }
        if (returningFromLink) {
            // Retorno do link mágico: o Supabase já processou o hash e criou a sessão.
            const linked = await getCurrentSession();
            cleanUrlHash();
            if (linked) { goNext(); return; }
            showView('magic');
            showMessage(primaryMsg(), 'error', MAGIC_LINK_ENABLED
                ? 'Não foi possível validar o link. Solicite um novo link de acesso.'
                : 'Não foi possível validar o link. Entre com seu e-mail e senha.');
            reveal();
            return;
        }

        // Sessão já ativa: vai direto ao destino — exceto se as páginas protegidas estiverem
        // devolvendo o usuário para cá em sequência (proteção contra laço de redirecionamento).
        const session = await getCurrentSession();
        let bounces = 0;
        try { bounces = recentBounces(sessionStorage.getItem(BOUNCE_KEY), Date.now()); } catch (e) { /* ignore */ }
        if (session && bounces < BOUNCE_LIMIT) { goNext(); return; }
        if (session) {
            try { sessionStorage.removeItem(BOUNCE_KEY); } catch (e) { /* ignore */ }
            showMessage(primaryMsg(), 'info', 'Não foi possível confirmar sua sessão automaticamente. Entre novamente.');
            await signOutUser();
        }
        reveal();
        showView('magic');
    }

    init();
})();