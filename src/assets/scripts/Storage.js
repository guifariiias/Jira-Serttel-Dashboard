// Storage.js — persistência local (localStorage): biblioteca de meses salvos e preferências de UI
    const STORAGE_KEY = 'jira_dashboard_months';
    const PREFS_KEY   = 'jira_dashboard_prefs';
    const JIRA_BASE_URL = 'https://zaeserttel.atlassian.net/browse/';
    function getSavedMonths() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch(e) { return {}; } }
    function saveMonth(key, data) { let saved=getSavedMonths(); saved[key]=data; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved)); }
    function deleteMonth(key) { let saved=getSavedMonths(); delete saved[key]; localStorage.setItem(STORAGE_KEY,JSON.stringify(saved)); }
    function buildMonthKey(mes,ano) { return `${mes}_${ano}`; }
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
