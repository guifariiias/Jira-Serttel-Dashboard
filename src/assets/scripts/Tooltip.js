// Tooltip.js — tooltip global (ícones "i" de ajuda) usado em cards e gráficos

    function initGlobalTooltip() {
        const tip = document.getElementById('jsTooltip');
        if (!tip) return;

        function position(target) {
            const rect = target.getBoundingClientRect();
            const tipRect = tip.getBoundingClientRect();
            let top = rect.top - tipRect.height - 10;
            let arrowBelow = false;
            if (top < 8) { top = rect.bottom + 10; arrowBelow = true; }

            const maxLeft = Math.max(8, window.innerWidth - tipRect.width - 8);
            let left = rect.left + rect.width / 2 - tipRect.width / 2;
            left = Math.min(Math.max(8, left), maxLeft);

            tip.style.top = top + 'px';
            tip.style.left = left + 'px';
            tip.classList.toggle('arrow-below', arrowBelow);
        }

        function show(target) {
            const text = target.getAttribute('data-tip');
            if (!text) return;
            tip.textContent = text;
            tip.classList.add('active');
            requestAnimationFrame(() => position(target));
        }
        function hide() { tip.classList.remove('active'); }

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
