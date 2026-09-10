// Storage.js — persistência local (localStorage): biblioteca de meses salvos e preferências de UI
    const STORAGE_KEY = 'jira_dashboard_months';
    const PREFS_KEY   = 'jira_dashboard_prefs';
    const LAST_UPDATE_KEY = 'jira_dashboard_last_update';
    const JIRA_BASE_URL = 'https://zaeserttel.atlassian.net/browse/';
    function getSavedMonths() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) { return {}; } }
    function getLastDataUpdate() {
        try {
            const raw = localStorage.getItem(LAST_UPDATE_KEY);
            if (!raw || raw === '0') return null;
            const ts = new Date(raw);
            if (Number.isNaN(ts.getTime()) || ts.getTime() <= 0) return null;
            return ts;
        } catch (e) {
            return null;
        }
    }
    function setLastDataUpdate(date = new Date()) {
        const value = date instanceof Date ? date : new Date(date);
        if (Number.isNaN(value.getTime()) || value.getTime() <= 0) return null;
        localStorage.setItem(LAST_UPDATE_KEY, value.toISOString());
        return value;
    }
    function formatLastUpdateDisplay(date) {
        const value = date instanceof Date ? date : new Date(date);
        if (!(value instanceof Date) || Number.isNaN(value.getTime()) || value.getTime() <= 0) return '—';
        return new Intl.DateTimeFormat('pt-BR', {
            dateStyle: 'short',
            timeStyle: 'short'
        }).format(value);
    }
    // Grava localmente de imediato (resposta instantânea na UI) e, se o Supabase estiver
    // configurado (Supabase.js), envia o mesmo mês para a tabela `saved_months` — a partir daí
    // o Realtime do Supabase propaga essa mudança para todos os outros usuários conectados.
    function saveMonth(key, data) {
        let saved=getSavedMonths(); saved[key]=data; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));
        setLastDataUpdate(new Date());
        if (typeof updateLastUpdateDate === 'function') updateLastUpdateDate();
        if (typeof upsertMonthToSupabase === 'function') upsertMonthToSupabase(key, data);
    }
    function deleteMonth(key) {
        let saved=getSavedMonths(); delete saved[key]; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));
        setLastDataUpdate(new Date());
        if (typeof updateLastUpdateDate === 'function') updateLastUpdateDate();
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
            if (typeof mes === 'string' && (mes.includes(',') || / e .+\//.test(mes))) {
                delete saved[k];
                changed = true;
            }
        });
        if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    }

    function getPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch(e) { return {}; } }
    function savePrefs(prefs) { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }
