    const STORAGE_KEY = 'jira_dashboard_months';
    const PREFS_KEY   = 'jira_dashboard_prefs';
    const JIRA_BASE_URL = 'https://zaeserttel.atlassian.net/browse/';
    function getSavedMonths() { return structuredClone(monthCache); }
    function saveMonth(key, data) { return saveMonthBatch({ [key]: data }); }
    function deleteMonth(key) { return saveMonthBatch({ [key]: null }); }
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
    function getPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch(e) { return {}; } }
    function savePrefs(prefs) { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); }