// Tooltip.js — tooltip global (ícones "i" de ajuda) usado em cards e gráficos

    function initGlobalTooltip() {
        const tip = document.getElementById('jsTooltip');
        if (!tip) return;
        let activeTarget = null;
        let positionFrame = 0;

        function position(target) {
            const rect = target.getBoundingClientRect();
            const tipRect = tip.getBoundingClientRect();
            let top = rect.top - tipRect.height - 10;
            let arrowBelow = false;
            const headerTooltip = Boolean(target.closest('.topbar, #sidebarMobileActions'));

            if (top < 8) {
                top = rect.bottom + 10;
                arrowBelow = true;
            }

            const maxLeft = Math.max(8, window.innerWidth - tipRect.width - 8);
            let left = rect.left + rect.width / 2 - tipRect.width / 2;
            left = Math.min(Math.max(8, left), maxLeft);
            tip.style.top = top + 'px';
            tip.style.left = left + 'px';
            tip.classList.toggle('arrow-below', arrowBelow && !headerTooltip);
            tip.classList.toggle('header-tooltip', headerTooltip);
        }

        function show(target) {
            const text = target.getAttribute('data-tip');
            if (!text) return;
            activeTarget = target;
            tip.textContent = text;
            tip.classList.add('active');
            cancelAnimationFrame(positionFrame);
            positionFrame = requestAnimationFrame(() => {
                if (activeTarget === target) position(target);
            });
        }
        function hide() {
            activeTarget = null;
            cancelAnimationFrame(positionFrame);
            tip.classList.remove('active');
        }

        document.addEventListener('mouseover', e => {
            const target = e.target.closest('[data-tip]');
            if (target) show(target);
        });
        document.addEventListener('mouseout', e => {
            const target = e.target.closest('[data-tip]');
            if (target && (!e.relatedTarget || !target.contains(e.relatedTarget))) hide();
        });
        document.addEventListener('focusin', e => {
            const target = e.target.closest('[data-tip]');
            if (target) show(target);
        });
        document.addEventListener('focusout', e => {
            const target = e.target.closest('[data-tip]');
            if (target) hide();
        });
        document.addEventListener('scroll', hide, true);
        document.querySelectorAll('.info-tip').forEach(el => { if (!el.hasAttribute('tabindex')) el.tabIndex = 0; });
    }
