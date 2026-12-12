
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

    async function resolve() {
        try {
            const info = await api('/api/jira/source');
            return info && info.source === 'jira' ? 'jira' : 'local';
        } catch (err) {
            console.warn('[TicketDataSource] Usando fonte local.', err && err.message);
            return 'local';
        }
    }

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
