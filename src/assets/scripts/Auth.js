// Auth.js — login/logout de verdade via Supabase Auth (e-mail + senha, ou link de acesso por e-mail).
// Substitui a antiga senha única compartilhada (hash fixo no código) por contas de usuário
// reais gerenciadas pelo Supabase. O cliente é o mesmo criado em Supabase.js (getSupabaseClient()),
// então não é preciso configurar nada além do que já está em SUPABASE_URL/SUPABASE_ANON_KEY.
//
// Como criar usuários: o dashboard não tem tela de cadastro pública — o administrador cadastra
// os e-mails em Supabase → Authentication → Users → "Add user" / "Invite user". Veja docs/LOGIN_LINK_MAGICO.md.
// Quem foi criado por convite (sem senha) só entra pelo link de acesso; quem tem senha pode usar as duas formas.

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

// Existe um token do Supabase salvo neste navegador? (chave "sb-<projeto>-auth-token")
function hasStoredAuthToken() {
    try {
        for (let i = 0; i < localStorage.length; i++) {
            if (/^sb-.+-auth-token$/.test(localStorage.key(i) || '')) return true;
        }
    } catch (e) { /* storage indisponível */ }
    return false;
}

// Ao trocar de página rapidamente (ex.: Quadro de Tarefas -> Dashboard), a página anterior pode
// ainda estar segurando o lock de autenticação ou renovando o token, e o primeiro getSession()
// da nova página volta vazio/com erro mesmo havendo login válido. Por isso, quando há token
// salvo, tentamos algumas vezes (com pequena espera) antes de concluir que não há sessão.
const AUTH_SESSION_ATTEMPTS = 4;
const AUTH_SESSION_RETRY_MS = 350;

async function getCurrentSession() {
    const client = getAuthClient();
    if (!client) return null;
    const attempts = hasStoredAuthToken() ? AUTH_SESSION_ATTEMPTS : 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            const { data, error } = await client.auth.getSession();
            if (data && data.session) return data.session;
            if (error) console.warn(`[Auth] Erro ao obter sessão (tentativa ${attempt}/${attempts}).`, error);
        } catch (err) {
            console.warn(`[Auth] Falha ao consultar sessão (tentativa ${attempt}/${attempts}).`, err);
        }
        if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, AUTH_SESSION_RETRY_MS * attempt));
    }
    return null;
}

// Login com e-mail + senha. Mensagem de erro genérica ("E-mail ou senha incorretos.") para não
// revelar se o e-mail existe.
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

// Login sem senha: envia o link mágico por e-mail. Só funciona para usuários JÁ cadastrados
// no Supabase (shouldCreateUser: false). Se o e-mail não existir, o Supabase responde com erro
// ("Signups not allowed for otp" / código otp_disabled ou user_not_found) e devolvemos
// { ok: false, notRegistered: true } para a tela avisar que o e-mail não tem acesso.
function isNotRegisteredError(error) {
    const msg = (error && error.message) || '';
    const code = (error && error.code) || '';
    return /^(otp_disabled|user_not_found)$/i.test(code)
        || /signups? not allowed|not allowed for otp|user not found/i.test(msg);
}

async function sendMagicLink(email) {
    const client = getAuthClient();
    if (!client) return { ok: false, error: 'Supabase não configurado.' };
    try {
        const { error } = await client.auth.signInWithOtp({
            email,
            options: {
                shouldCreateUser: false,
                emailRedirectTo: window.location.href.split('#')[0].split('?')[0]
            }
        });
        if (error) {
            if (isNotRegisteredError(error)) {
                return { ok: false, notRegistered: true, error: 'Este e-mail não está cadastrado no sistema. Fale com o administrador para solicitar acesso.' };
            }
            return { ok: false, error: translateAuthError(error) };
        }
        return { ok: true };
    } catch (err) {
        console.error('[Auth] Falha ao enviar o link de acesso.', err);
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
        if (event === 'SIGNED_OUT') {
            lockDashboardForAuth();
        } else if (!session) {
            // INITIAL_SESSION sem sessão: quem decide entre login e dashboard é o gate de cada
            // página (getCurrentSession com novas tentativas). Bloquear aqui causava o "pisca"
            // do modal de login ao navegar entre páginas.
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            unlockDashboard(session.user);
        }
    });
}
