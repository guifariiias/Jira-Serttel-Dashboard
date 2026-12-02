// Storage.js — persistência local (localStorage): biblioteca de meses salvos e preferências de UI
    const STORAGE_KEY = 'jira_dashboard_months';
    const PREFS_KEY   = 'jira_dashboard_prefs';
    const JIRA_BASE_URL = 'https://zaeserttel.atlassian.net/browse/';
    function getSavedMonths() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) { return {}; } }
    // Grava localmente de imediato (resposta instantânea na UI) e, se o Supabase estiver
    // configurado (Supabase.js), envia o mesmo mês para a tabela `saved_months` — a partir daí
    // o Realtime do Supabase propaga essa mudança para todos os outros usuários conectados.
    function saveMonth(key, data) {
        let saved=getSavedMonths(); saved[key]=data; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));
        if (typeof upsertMonthToSupabase === 'function') return upsertMonthToSupabase(key, data); // Promise<boolean> (false = não sincronizou)
        return Promise.resolve(true);
    }
    function deleteMonth(key) {
        let saved=getSavedMonths(); delete saved[key]; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));
        if (typeof deleteMonthFromSupabase === 'function') deleteMonthFromSupabase(key);
    }
    function buildMonthKey(mes,ano) { return `${mes}_${ano}`; }

    // Ordem cronológica dos meses. Antes do Supabase, a ordem vinha "de graça" porque
    // MonthsData.js/initDefaultMonths gravava os meses em sequência (Jan, Fev, ...) e o
    // localStorage preservava a ordem de inserção nas chaves do objeto. Com o Supabase, os
    // dados chegam via `select('*')` (sem ORDER BY) e a ordem das linhas retornadas pelo banco
    // não é garantida — por isso os meses apareciam "fora de ordem" no modal/carregamento.
    // Esta função deve ser usada em qualquer lugar que precise listar/ordenar meses salvos.
    const MONTH_ORDER = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    function monthSortIndex(mes, ano) {
        const idx = MONTH_ORDER.indexOf(mes);
        return (parseInt(ano, 10) || 0) * 12 + (idx === -1 ? 0 : idx);
    }
    function getSortedMonthKeys(saved) {
        return Object.keys(saved).sort((a, b) => {
            const A = saved[a] || {}, B = saved[b] || {};
            return monthSortIndex(A.mes, A.ano) - monthSortIndex(B.mes, B.ano);
        });
    }
    function cleanupCorruptedSavedMonths() {
        // Remove entradas de meses "combinados" que foram gravadas indevidamente na biblioteca
        // (nomes de mês reais nunca contêm vírgula ou " e ").
        const saved = getSavedMonths();
        let changed = false;
        Object.keys(saved).forEach(k => {
            const mes = saved[k] && saved[k].mes;
            if (typeof mes === 'string' && (mes.includes(',') || mes.includes('/') || / e .+\//.test(mes))) {
                delete saved[k];
                changed = true;
                if (typeof deleteMonthFromSupabase === 'function') deleteMonthFromSupabase(k); // remove também do Supabase, senão volta no próximo sync
            }
        });
        if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    }

    function getPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch(e) { return {}; } }
    function savePrefs(prefs) { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }