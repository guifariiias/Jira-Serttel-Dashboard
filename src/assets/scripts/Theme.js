// Theme.js — alternância entre tema claro/escuro

    function applyTheme(theme) {
        const isDark = theme === 'dark';
        document.body.classList.toggle('theme-dark', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        Chart.defaults.color = isDark ? '#dce7df' : '#5a7268';
        Chart.defaults.plugins.tooltip.backgroundColor = isDark ? '#111b15' : '#10231c';
        Chart.defaults.plugins.tooltip.titleColor = isDark ? '#f4fff6' : '#ffffff';
        Chart.defaults.plugins.tooltip.bodyColor = isDark ? '#f4fff6' : '#ffffff';
        Chart.defaults.scale.grid.color = isDark ? 'rgba(255,255,255,0.10)' : '#eef2ef';
        const btn = document.getElementById('themeToggleBtn');
        const icon = document.getElementById('themeToggleIcon');
        if (btn) {
            btn.setAttribute('aria-pressed', String(isDark));
            btn.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
        }
        if (icon) {
            icon.className = isDark ? 'fas fa-sun theme-toggle-sun' : 'fas fa-moon theme-toggle-moon';
        }
        if (typeof updateDashboard === 'function') updateDashboard();
    }

    function toggleTheme() {
        const nextTheme = document.body.classList.contains('theme-dark') ? 'light' : 'dark';
        const prefs = getPrefs();
        prefs.theme = nextTheme;
        savePrefs(prefs);
        applyTheme(nextTheme);
    }
