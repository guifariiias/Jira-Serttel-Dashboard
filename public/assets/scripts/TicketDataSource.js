// TicketDataSource.js — ponto único do frontend para saber de onde vêm os chamados.
// NÃO está incluído em index.html/kanban.html: o dashboard segue usando saved_months/MonthsData.js
// exatamente como hoje. Quando a integração for ativada, basta incluir este arquivo e consumir
// TicketDataSource.resolve() / loadIssues(). Qualquer falha devolve 'local' (fail-safe) e nunca lança.
// Não há credenciais do Jira aqui: o navegador só envia o token de sessão do Supabase para /api/jira/*.

const TicketDataSource = (() => {
    const API_TIMEOUT_MS = 8000;

    async function authHeaders() {
        const client = typeof getSupabaseClient === 'function' ? getSupabaseClient() : null;
        if (!client) return null;
        const { data } = await client.auth.getSession();
        const token = data && data.session && data.session.access_token;
        return token ? { Authorization: `Bearer ${token}` } : null;
    }

    async function api(path) {
        const headers = await authHeaders();
        if (!headers) throw new Error('sem sessão');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
        try {
            const res = await fetch(path, { headers, signal: controller.signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        } finally {
            clearTimeout(timer);
        }
    }

    // 'local' (padrão) ou 'jira' — decidido pelo backend (TICKET_DATA_SOURCE).
    async function resolve() {
        try {
            const info = await api('/api/jira/source');
            return info && info.source === 'jira' ? 'jira' : 'local';
        } catch (err) {
            console.warn('[TicketDataSource] Usando fonte local.', err && err.message);
            return 'local';
        }
    }

    // Chamados do Jira já no formato interno { chave, resumo, setor, relator, prioridade, resolucao, criado, atualizado }.
    // Em caso de erro devolve null: o chamador deve manter os dados atuais.
    async function loadIssues({ from, to } = {}) {
        try {
            const issues = [];
            let pageToken = '';
            for (let page = 0; page < 50; page++) {
                const qs = new URLSearchParams();
                if (from) qs.set('from', from);
                if (to) qs.set('to', to);
                if (pageToken) qs.set('pageToken', pageToken);
                const data = await api('/api/jira/issues' + (qs.toString() ? '?' + qs : ''));
                issues.push(...(data.issues || []));
                if (data.isLast || !data.nextPageToken) return issues;
                pageToken = data.nextPageToken;
            }
            return issues;
        } catch (err) {
            console.warn('[TicketDataSource] Falha ao carregar chamados do Jira; mantendo dados atuais.', err && err.message);
            return null;
        }
    }

    return { resolve, loadIssues };
})();
