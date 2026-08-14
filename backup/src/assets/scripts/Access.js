// Access.js — bloqueio por senha do dashboard, controle de scroll do body e limpeza de cache

    async function isValidAccessPassword(password) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
        const hashHex = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
        return hashHex === ACCESS_PASSWORD_HASH;
    }

    function unlockDashboard() {
        const overlay = document.getElementById('accessOverlay');
        const shell = document.getElementById('dashboardShell');
        if (!overlay || !shell) return;
        overlay.style.display = 'none';
        shell.classList.remove('blurred');
        localStorage.setItem(ACCESS_TS_KEY, Date.now().toString());
        unlockScroll();
    }

    function isDashboardUnlocked() {
        const stored = Number(localStorage.getItem(ACCESS_TS_KEY) || 0);
        return stored > 0 && (Date.now() - stored) < ACCESS_WINDOW_MS;
    }

    function applyAccessState() {
        const overlay = document.getElementById('accessOverlay');
        const shell = document.getElementById('dashboardShell');
        if (!overlay || !shell) return;
        if (isDashboardUnlocked()) {
            overlay.style.display = 'none';
            shell.classList.remove('blurred');
            unlockScroll();
        } else {
            overlay.style.display = 'flex';
            shell.classList.add('blurred');
            lockScroll();
        }
    }

    function clearDashboardCache() {
        if (!confirm('Deseja procurar uma nova atualização? (Isso irá limpar o cache da página.)')) return;
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(PREFS_KEY);
        location.reload();
    }

    function lockScroll() {
        const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
        document.documentElement.style.overflow = 'hidden';
        document.documentElement.style.paddingRight = scrollBarWidth + 'px';
        document.body.style.overflow = 'hidden';
    }

    function unlockScroll() {
        document.documentElement.style.overflow = '';
        document.documentElement.style.paddingRight = '';
        document.body.style.overflow = '';
    }
