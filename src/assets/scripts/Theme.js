// Theme.js — alternância entre tema claro/escuro

    function applyTheme(theme) {
        const isDark = theme === 'dark';
        document.body.classList.toggle('theme-dark', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        Chart.defaults.color = isDark ? '#9a968f' : '#7d7367';
        Chart.defaults.plugins.legend.labels.color = isDark ? '#cfccc7' : '#4a4238';
        Chart.defaults.plugins.tooltip.backgroundColor = isDark ? '#f5f4f2' : '#1c1712';
        Chart.defaults.plugins.tooltip.titleColor = isDark ? '#1c1712' : '#f5f4f2';
        Chart.defaults.plugins.tooltip.bodyColor = isDark ? '#1c1712' : '#f5f4f2';
        Chart.defaults.scale.grid.color = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(28,23,18,0.07)';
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
