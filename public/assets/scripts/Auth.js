let currentAuthUser = null,
  authListenerBound = !1;
function isAuthConfigured() {
  return isSupabaseConfigured();
}
function getAuthClient() {
  return getSupabaseClient();
}
function translateAuthError(t) {
  const e = (t && t.message) || '';
  return /invalid login credentials/i.test(e)
    ? 'E-mail ou senha incorretos.'
    : /email not confirmed/i.test(e)
      ? 'Confirme seu e-mail antes de entrar.'
      : /rate limit|too many requests/i.test(e)
        ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
        : /user not found/i.test(e)
          ? 'Não existe usuário cadastrado com este e-mail.'
          : e || 'Não foi possível entrar. Tente novamente.';
}
function hasStoredAuthToken() {
  try {
    for (let t = 0; t < localStorage.length; t++)
      if (/^sb-.+-auth-token$/.test(localStorage.key(t) || '')) return !0;
  } catch (t) {}
  return !1;
}
const AUTH_SESSION_ATTEMPTS = 4,
  AUTH_SESSION_RETRY_MS = 350;
async function getCurrentSession() {
  const t = getAuthClient();
  if (!t) return null;
  const e = hasStoredAuthToken() ? 4 : 1;
  for (let r = 1; r <= e; r++) {
    try {
      const { data: o, error: n } = await t.auth.getSession();
      if (o && o.session) return o.session;
      n && console.warn(`[Auth] Erro ao obter sessão (tentativa ${r}/${e}).`, n);
    } catch (t) {
      console.warn(`[Auth] Falha ao consultar sessão (tentativa ${r}/${e}).`, t);
    }
    r < e && (await new Promise((t) => setTimeout(t, 350 * r)));
  }
  return null;
}
async function signInWithEmail(email, password) {
  const r = getAuthClient();
  if (!r) return { ok: !1, error: 'Supabase não configurado. Contate o administrador.' };
  try {
    const { data: o, error: n } = await r.auth.signInWithPassword({ email, password });
    return n ? { ok: !1, error: translateAuthError(n) } : ((currentAuthUser = o.user), { ok: !0, user: o.user });
  } catch (t) {
    return (
      console.error('[Auth] Falha ao entrar.', t),
      { ok: !1, error: 'Não foi possível entrar. Verifique sua conexão e tente novamente.' }
    );
  }
}
async function signOutUser(allDevices = false) {
  const client = getAuthClient();
  try {
    if (!client) throw new Error('Sessão indisponível');
    const { error } = await client.auth.signOut({ scope: allDevices === true ? 'global' : 'local' });
    if (error) throw error;
    currentAuthUser = null;
    return true;
  } catch {
    window.alert(allDevices
      ? 'Não foi possível confirmar a saída em todos os dispositivos. Confira a conexão e tente novamente.'
      : 'Não foi possível encerrar esta sessão. Confira a conexão e tente novamente.');
    return false;
  }
}
function isNotRegisteredError(t) {
  const e = (t && t.message) || '',
    r = (t && t.code) || '';
  return (
    /^(otp_disabled|user_not_found)$/i.test(r) ||
    /signups? not allowed|not allowed for otp|user not found/i.test(e)
  );
}
async function sendMagicLink(t) {
  const e = getAuthClient();
  if (!e) return { ok: !1, error: 'Supabase não configurado.' };
  try {
    const { error: r } = await e.auth.signInWithOtp({
      email: t,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.href.split('#')[0].split('?')[0] },
    });
    return r
      ? isNotRegisteredError(r)
        ? {
            ok: !1,
            notRegistered: true,
            error: 'Este e-mail não está cadastrado no sistema. Fale com o administrador para solicitar acesso.',
          }
        : { ok: !1, error: translateAuthError(r) }
      : { ok: !0 };
  } catch (t) {
    return (
      console.error('[Auth] Falha ao enviar o link de acesso.', t),
      { ok: !1, error: 'Não foi possível enviar o e-mail agora. Tente novamente.' }
    );
  }
}
function initAuthListener() {
  const t = getAuthClient();
  t &&
    !authListenerBound &&
    ((authListenerBound = !0),
    t.auth.onAuthStateChange((t, e) => {
      if (e && currentAuthUser && currentAuthUser.id !== e.user.id) {
        document.documentElement.classList.add('auth-checking');
        location.reload();
        return;
      }
      ((currentAuthUser = e ? e.user : null),
        'SIGNED_OUT' === t
          ? lockDashboardForAuth()
          : e &&
            (('SIGNED_IN' !== t && 'TOKEN_REFRESHED' !== t && 'USER_UPDATED' !== t) || unlockDashboard(e.user)));
    }));
}
