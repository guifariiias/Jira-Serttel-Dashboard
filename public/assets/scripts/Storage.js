    const STORAGE_KEY = 'jira_dashboard_months';
    const PREFS_KEY   = 'jira_dashboard_prefs';
    const JIRA_BASE_URL = 'https://zaeserttel.atlassian.net/browse/';
    function getSavedMonths() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) { return {}; } }
    function saveMonth(key, data) {
        let saved=getSavedMonths(); saved[key]=data; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));
        if (typeof upsertMonthToSupabase === 'function') return upsertMonthToSupabase(key, data);
        return Promise.resolve(true);
    }
    function deleteMonth(key) {
        let saved=getSavedMonths(); delete saved[key]; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));
        if (typeof deleteMonthFromSupabase === 'function') deleteMonthFromSupabase(key);
    }
    function buildMonthKey(mes,ano) { return `${mes}_${ano}`; }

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
        const saved = getSavedMonths();
        let changed = false;
        Object.keys(saved).forEach(k => {
            const mes = saved[k] && saved[k].mes;
            if (typeof mes === 'string' && (mes.includes(',') || mes.includes('/') || / e .+\//.test(mes))) {
                delete saved[k];
                changed = true;
                if (typeof deleteMonthFromSupabase === 'function') deleteMonthFromSupabase(k);
            }
        });
        if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    }

    function getPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch(e) { return {}; } }
    function savePrefs(prefs) { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }