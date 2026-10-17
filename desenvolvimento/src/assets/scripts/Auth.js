// Auth.js — login/logout de verdade via Supabase Auth (e-mail + senha).
// Substitui a antiga senha única compartilhada (hash fixo no código) por contas de usuário
// reais gerenciadas pelo Supabase. O cliente é o mesmo criado em Supabase.js (getSupabaseClient()),
// então não é preciso configurar nada além do que já está em SUPABASE_URL/SUPABASE_ANON_KEY.
//
// Como criar usuários: o dashboard não tem tela de cadastro pública — o administrador cria
// as contas em Supabase → Authentication → Users → "Add user" (ou "Invite user", que manda um
// e-mail para a pessoa definir a própria senha). Veja supabase/SETUP.md para o passo a passo.

let currentAuthUser = null;
let authListenerBound = false;

function isAuthConfigured() {
    return isSupabaseConfigured();
}

function getAuthClient() {
    return getSupabaseClient();
}

// Traduz as mensagens de erro mais comuns do Supabase Auth para PT-BR; mantém a mensagem
// original (em inglês) como fallback para erros não mapeados, para não esconder informação.
function translateAuthError(error) {
    const msg = (error && error.message) || '';
    if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
    if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail antes de entrar.';
    if (/rate limit|too many requests/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
    if (/user not found/i.test(msg)) return 'Não existe usuário cadastrado com este e-mail.';
    return msg || 'Não foi possível entrar. Tente novamente.';
}

async function getCurrentSession() {
    const client = getAuthClient();
    if (!client) return null;
    try {
        const { data, error } = await client.auth.getSession();
        if (error) { console.error('[Auth] Erro ao obter sessão.', error); return null; }
        return data ? data.session : null;
    } catch (err) {
        console.error('[Auth] Falha ao consultar sessão.', err);
        return null;
    }
}

async function signInWithEmail(email, password) {
    const client = getAuthClient();
    if (!client) return { ok: false, error: 'Supabase não configurado. Contate o administrador.' };
    try {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) return { ok: false, error: translateAuthError(error) };
        currentAuthUser = data.user;
        return { ok: true, user: data.user };
    } catch (err) {
        console.error('[Auth] Falha ao entrar.', err);
        return { ok: false, error: 'Não foi possível entrar. Verifique sua conexão e tente novamente.' };
    }
}

async function signOutUser() {
    const client = getAuthClient();
    if (!client) return;
    try { await client.auth.signOut(); } catch (err) { console.error('[Auth] Falha ao sair.', err); }
    currentAuthUser = null;
}

// Envia o e-mail de redefinição de senha (o Supabase cuida do template/link).
async function sendPasswordReset(email) {
    const client = getAuthClient();
    if (!client) return { ok: false, error: 'Supabase não configurado.' };
    try {
        const { error } = await client.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.href.split('#')[0].split('?')[0]
        });
        if (error) return { ok: false, error: translateAuthError(error) };
        return { ok: true };
    } catch (err) {
        console.error('[Auth] Falha ao solicitar redefinição de senha.', err);
        return { ok: false, error: 'Não foi possível enviar o e-mail agora. Tente novamente.' };
    }
}

// Mantém a tela de login/dashboard sincronizada quando a sessão muda por qualquer motivo que
// não seja o próprio formulário de login desta aba: expiração do token, logout feito em outra
// aba/dispositivo, ou renovação automática do token em segundo plano.
function initAuthListener() {
    const client = getAuthClient();
    if (!client || authListenerBound) return;
    authListenerBound = true;
    client.auth.onAuthStateChange((event, session) => {
        currentAuthUser = session ? session.user : null;
        if (event === 'SIGNED_OUT' || !session) {
            lockDashboardForAuth();
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            unlockDashboard(session.user);
        }
    });
}
