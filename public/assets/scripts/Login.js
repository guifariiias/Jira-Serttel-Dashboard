!(function () {
  'use strict';
  const MAGIC_LINK_ENABLED = false;
  const e = 'index.html',
    t = /^(index|tarefas)\.html(#[\w-]{1,40})?$/,
    n = 'jira_dashboard_prefs',
    i = 'serttel_login_bounce',
    o = 'serttel_login_next',
    a = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function r(n) {
    return 'string' == typeof n && t.test(n) ? n : e;
  }
  function s(t, n) {
    try {
      const e = JSON.parse(t || 'null');
      if (e && 'number' == typeof e.t && n - e.t >= 0 && n - e.t < 36e5) return r(e.next);
    } catch (e) {}
    return e;
  }
  function c(e) {
    return a.test(String(e || '').trim());
  }
  function l(e, t) {
    let n = [];
    try {
      n = JSON.parse(e || '[]');
    } catch (e) {
      n = [];
    }
    return Array.isArray(n) ? n.filter((e) => 'number' == typeof e && t - e >= 0 && t - e < 15e3).length : 0;
  }
  function d(e) {
    return Boolean(e && 'function' == typeof e.getModifierState && e.getModifierState('CapsLock'));
  }
  const u = { safeNext: r, isEmail: c, readStoredNext: s, recentBounces: l, isCapsLockOn: d, DEFAULT_NEXT: e };
  if ('undefined' != typeof module && module.exports) return void (module.exports = u);
  const m = (e) => document.getElementById(e);
  let g = e,
    f = !1;
  function v() {
    document.documentElement.classList.remove('auth-checking');
  }
  function h() {
    if (!f) {
      f = !0;
      try {
        (sessionStorage.removeItem(i), localStorage.removeItem(o));
      } catch (e) {}
      location.replace(g);
    }
  }
  function y(e, t, n) {
    ((e.className = 'lg-alert' + (t ? ` lg-alert-${t}` : '')), (e.textContent = n || ''), (e.hidden = !n));
  }
  function p(e, t, n) {
    const i = e.querySelector('.lg-btn-label');
    (t
      ? ((e.dataset.label = i.textContent), (i.textContent = n))
      : e.dataset.label && (i.textContent = e.dataset.label),
      (e.disabled = t),
      e.classList.toggle('is-loading', t),
      e.setAttribute('aria-busy', String(t)));
  }
  function E(e, t) {
    t ? e.setAttribute('aria-invalid', 'true') : e.removeAttribute('aria-invalid');
  }
  function w(e) {
    if (!MAGIC_LINK_ENABLED) e = 'login';
    const t = m('viewMagic'),
      n = m('viewLogin');
    if (
      ((t.hidden = 'magic' !== e),
      (n.hidden = 'login' !== e),
      document.documentElement.classList.contains('auth-checking'))
    )
      return;
    const i = 'login' === e ? (m('loginEmail').value ? m('loginPassword') : m('loginEmail')) : m('magicEmail');
    i && i.focus({ preventScroll: !0 });
  }
  function S() {
    (location.hash || location.search) &&
      window.history &&
      history.replaceState &&
      history.replaceState(null, '', location.pathname);
  }
  function L(e) {
    (document.body.classList.toggle('theme-dark', e),
      document.documentElement.setAttribute('data-theme', e ? 'dark' : 'light'),
      (document.documentElement.style.colorScheme = e ? 'dark' : 'light'));
    const t = m('themeToggle');
    (t.setAttribute('aria-pressed', String(e)),
      t.setAttribute('aria-label', e ? 'Ativar tema claro' : 'Ativar tema escuro'),
      (m('themeToggleIcon').className = e ? 'fas fa-sun' : 'fas fa-moon'));
  }
  function b() {
    const e = !document.body.classList.contains('theme-dark'),
      t = (function () {
        try {
          return JSON.parse(localStorage.getItem(n) || '{}') || {};
        } catch (e) {
          return {};
        }
      })();
    t.theme = e ? 'dark' : 'light';
    try {
      localStorage.setItem(n, JSON.stringify(t));
    } catch (e) {}
    L(e);
  }
  function k(e, t) {
    let n = 30;
    const i = e.querySelector('.lg-btn-label');
    (clearInterval(e._cooldown), (e.disabled = !0));
    const o = () => {
      if (n <= 0)
        return (clearInterval(e._cooldown), (e.disabled = !1), void (i.textContent = e.dataset.label || t));
      ((i.textContent = `Reenviar em ${n}s`), (n -= 1));
    };
    (o(), (e._cooldown = setInterval(o, 1e3)));
  }
  async function x(e, t, n) {
    (p(t, !0, n),
      (function () {
        try {
          localStorage.setItem(o, JSON.stringify({ next: g, t: Date.now() }));
        } catch (e) {}
      })());
    if (!MAGIC_LINK_ENABLED) return;
    const i = await sendMagicLink(e);
    return (p(t, !1), i);
  }
  async function C(e) {
    e.preventDefault();
    const t = m('magicMsg'),
      n = m('magicEmail');
    (y(t, '', ''), E(n, !1));
    const i = n.value.trim();
    if (!i || !c(i))
      return (E(n, !0), y(t, 'error', i ? 'Informe um e-mail válido.' : 'Informe seu e-mail.'), void n.focus());
    const o = await x(i, m('magicSubmit'), 'Enviando...');
    if (!o.ok) return (E(n, !0), y(t, 'error', o.error), void n.focus());
    !(function (e) {
      ((m('magicSentEmail').textContent = e),
        (m('magicForm').hidden = !0),
        (m('magicAlt').hidden = !0),
        (m('magicSent').hidden = !1));
      const t = m('magicResend');
      ((t.dataset.label = 'Reenviar link'), k(t, 'Reenviar link'));
    })(i);
  }
  async function M() {
    const e = m('magicMsg');
    y(e, '', '');
    const t = await x(m('magicEmail').value.trim(), m('magicResend'), 'Enviando...');
    if (!t.ok) return (y(e, 'error', t.error), void (m('magicResend').disabled = !1));
    k(m('magicResend'), 'Reenviar link');
  }
  function A() {
    ((m('magicSent').hidden = !0),
      (m('magicForm').hidden = !1),
      (m('magicAlt').hidden = !1),
      y(m('magicMsg'), '', ''),
      E(m('magicEmail'), !1));
  }
  async function I(e) {
    e.preventDefault();
    const t = m('loginMsg'),
      n = m('loginEmail'),
      i = m('loginPassword');
    (y(t, '', ''), E(n, !1), E(i, !1));
    const email = n.value.trim(),
      password = i.value;
    if (!email || !c(email))
      return (E(n, !0), y(t, 'error', email ? 'Informe um e-mail válido.' : 'Informe seu e-mail.'), void n.focus());
    if (!password) return (E(i, !0), y(t, 'error', 'Informe sua senha.'), void i.focus());
    const r = m('loginSubmit');
    p(r, !0, 'Entrando...');
    const s = await signInWithEmail(email, password);
    s.ok ? h() : (p(r, !1), (i.value = ''), E(n, !0), E(i, !0), y(t, 'error', s.error), i.focus());
  }
  const F = [
      [1.5, 12],
      [4.5, 6.5],
      [8, 4.5],
      [12, 4.5],
      [16, 4.5],
      [19.5, 6.5],
      [22.5, 12],
      [19.5, 17.5],
      [16, 19.5],
      [12, 19.5],
      [8, 19.5],
      [4.5, 17.5],
      [1.5, 12],
    ],
    N = [
      [2, 10.5],
      [5, 15.5],
      [8.5, 17],
      [12, 17],
      [15.5, 17],
      [19, 15.5],
      [22, 10.5],
      [19, 15.5],
      [15.5, 17],
      [12, 17],
      [8.5, 17],
      [5, 15.5],
      [2, 10.5],
    ];
  let R = null;
  function _(e, t) {
    const n = (function (e) {
        const t = F.map((t, n) => [t[0] + (N[n][0] - t[0]) * e, t[1] + (N[n][1] - t[1]) * e]),
          n = (e) => e[0].toFixed(3) + ' ' + e[1].toFixed(3);
        return (
          'M' +
          n(t[0]) +
          'C' +
          n(t[1]) +
          ' ' +
          n(t[2]) +
          ' ' +
          n(t[3]) +
          'C' +
          n(t[4]) +
          ' ' +
          n(t[5]) +
          ' ' +
          n(t[6]) +
          'C' +
          n(t[7]) +
          ' ' +
          n(t[8]) +
          ' ' +
          n(t[9]) +
          'C' +
          n(t[10]) +
          ' ' +
          n(t[11]) +
          ' ' +
          n(t[12]) +
          'Z'
        );
      })(t),
      i = e.querySelector('.lg-eye-outline'),
      o = e.querySelector('#lgEyeClip path');
    (i && i.setAttribute('d', n), o && o.setAttribute('d', n));
  }
  function O(e) {
    if (R) return;
    const t = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
      n = e.querySelector('.lg-look'),
      i =
        n && window.DOMMatrix
          ? new DOMMatrix(
              'none' === getComputedStyle(n).transform ? 'matrix(1,0,0,1,0,0)' : getComputedStyle(n).transform,
            )
          : null;
    (e.style.setProperty('--lg-from-x', (i ? i.e : -3.3).toFixed(2) + 'px'),
      e.style.setProperty('--lg-from-y', (i ? i.f : 0.5).toFixed(2) + 'px'),
      e.classList.remove('is-reading', 'is-settle'),
      e.classList.add('is-closing'));
    const o = t ? 300 : 220,
      a = t ? 160 : 380,
      r = (R = { raf: 0, timer: 0 });
    r.timer = setTimeout(() => {
      const n = performance.now();
      !(function i(o) {
        if (R !== r) return;
        const s = Math.min(1, (o - n) / a);
        var c;
        (_(e, t ? s : (c = s) < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2),
          s < 1
            ? (r.raf = requestAnimationFrame(i))
            : (function (e, t) {
                if (
                  ((R = null),
                  e.classList.add('is-swap'),
                  e.setAttribute('aria-pressed', 'false'),
                  e.classList.remove('is-closing'),
                  e.offsetWidth,
                  e.classList.remove('is-swap'),
                  _(e, 0),
                  t)
                )
                  return;
                (e.classList.add('is-settle'), setTimeout(() => e.classList.remove('is-settle'), 380));
              })(e, t));
      })(n);
    }, o);
  }
  function P() {
    const e = m('loginPassword'),
      t = m('loginEye'),
      n = 'password' === e.type,
      i = e.selectionStart,
      o = e.selectionEnd;
    ((e.type = n ? 'text' : 'password'),
      t.setAttribute('aria-label', n ? 'Ocultar senha' : 'Mostrar senha'),
      n
        ? (!(function (e) {
            R &&
              (cancelAnimationFrame(R.raf),
              clearTimeout(R.timer),
              (R = null),
              _(e, 0),
              e.classList.remove('is-closing'));
          })(t),
          t.classList.remove('is-settle'),
          t.setAttribute('aria-pressed', 'true'))
        : O(t),
      e.focus({ preventScroll: !0 }));
    try {
      e.setSelectionRange(i, o);
    } catch (e) {}
  }
  function D() {
    ((m('loginEmail').value = m('magicEmail').value.trim()), y(m('loginMsg'), '', ''), w('login'));
  }
  function T() {
    ((m('magicEmail').value = m('loginEmail').value.trim()), A(), w('magic'));
  }
  function q() {
    return m('loginMsg');
  }
  function B() {
    ((m('lgYear').textContent = String(new Date().getFullYear())),
      L(document.body.classList.contains('theme-dark')),
      m('themeToggle').addEventListener('click', b),
      m('magicForm').addEventListener('submit', C),
      m('magicResend').addEventListener('click', M),
      m('magicChange').addEventListener('click', () => {
        (A(), m('magicEmail').focus());
      }),
      m('goPassword').addEventListener('click', D),
      m('goMagic').addEventListener('click', T),
      m('loginForm').addEventListener('submit', I),
      m('loginEye').addEventListener('click', P),
      m('loginEye').addEventListener('mousedown', (e) => e.preventDefault()),
      (function () {
        const e = m('loginPassword'),
          t = m('loginEye');
        (e.addEventListener('input', () => {
          'true' !== t.getAttribute('aria-pressed') ||
            t.classList.contains('is-closing') ||
            (t.classList.remove('is-reading'), t.offsetWidth, t.classList.add('is-reading'));
        }),
          t.addEventListener('animationend', (e) => {
            'lg-read' === e.animationName && t.classList.remove('is-reading');
          }));
      })(),
      (function () {
        const e = m('loginPassword'),
          t = m('loginPwField'),
          n = m('loginCapsLive');
        let i = !1;
        function o(e) {
          e !== i && ((i = e), t.classList.toggle('is-caps', i), (n.textContent = i ? 'Caps Lock ativado' : ''));
        }
        const a = (e) => o(d(e));
        (e.addEventListener('keydown', a),
          e.addEventListener('keyup', a),
          e.addEventListener('mousedown', a),
          e.addEventListener('blur', () => o(!1)));
      })(),
      (m('goMagic').hidden = !MAGIC_LINK_ENABLED),
      (m('viewMagic').hidden = !0),
      (m('viewLogin').hidden = !1));
  }
  !(async function () {
    if ((B(), !isAuthConfigured()))
      return (
        y(m('magicMsg'), 'error', 'Supabase não configurado. Contate o administrador.'),
        y(m('loginMsg'), 'error', 'Supabase não configurado. Contate o administrador.'),
        void v()
      );
    const e = new URLSearchParams(location.hash.replace(/^#/, '')),
      t = new URLSearchParams(location.search).get('next'),
      n = Boolean(e.get('access_token'));
    if (t) g = r(t);
    else
      try {
        g = s(localStorage.getItem(o), Date.now());
      } catch (e) {}
    if (
      (location.search &&
        window.history &&
        history.replaceState &&
        history.replaceState(null, '', location.pathname + location.hash),
      e.get('error') || e.get('error_code'))
    )
      return (
        S(),
        w('magic'),
        y(q(), 'error', 'O link de acesso está desativado no momento. Entre com seu e-mail e senha.'),
        void v()
      );
    if (n) {
      const e = await getCurrentSession();
      return (
        S(),
        e
          ? void h()
          : (w('magic'),
            y(q(), 'error', 'Não foi possível validar o link. Entre com seu e-mail e senha.'),
            void v())
      );
    }
    const a = await getCurrentSession();
    let c = 0;
    try {
      c = l(sessionStorage.getItem(i), Date.now());
    } catch (e) {}
    if (a && c < 3) h();
    else {
      if (a) {
        try {
          sessionStorage.removeItem(i);
        } catch (e) {}
        (y(q(), 'info', 'Não foi possível confirmar sua sessão automaticamente. Entre novamente.'),
          await signOutUser());
      }
      (v(), w('magic'));
    }
  })();
})();
