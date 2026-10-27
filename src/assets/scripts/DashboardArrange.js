// Reordenação de seções e cards do dashboard com mouse, toque e teclado.
(() => {
    const STORAGE_KEY = 'jira_dashboard_layout_v1';
    const root = document.querySelector('.dashboard-container');
    if (!root) return;

    let activeDrag = null;

    function reportStorageError(action, error) {
        console.error(`[DashboardArrange] Não foi possível ${action} a ordem do dashboard:`, error);
    }

    function readLayout() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (!saved) return {};
            const parsed = JSON.parse(saved);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new TypeError('Formato de layout inválido.');
            }
            return parsed;
        } catch (error) {
            reportStorageError('ler', error);
            return {};
        }
    }

    function groupKey(group) {
        if (group === root) return 'sections';
        const section = group.closest('.charts-section');
        return `cards:${section ? section.id : 'charts'}`;
    }

    function itemsIn(group) {
        return Array.from(group.children).filter(element => element.matches('[data-sort-item]'));
    }

    function applySavedOrder() {
        const layout = readLayout();
        const groups = [root, ...root.querySelectorAll('.charts-row')];
        groups.forEach(group => {
            const savedOrder = layout[groupKey(group)];
            if (!Array.isArray(savedOrder)) return;
            const items = itemsIn(group);
            const byId = new Map(items.map(item => [item.id, item]));
            savedOrder.forEach(id => {
                const item = byId.get(id);
                if (!item) return;
                group.appendChild(item);
                byId.delete(id);
            });
            byId.forEach(item => group.appendChild(item));
        });
    }

    function saveOrder(group) {
        const layout = readLayout();
        layout[groupKey(group)] = itemsIn(group).map(item => item.id);
        saveLayout(layout);
    }

    function saveLayout(layout) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
        } catch (error) {
            reportStorageError('salvar', error);
        }
    }

    function removeSavedSizes() {
        const layout = readLayout();
        if (!Object.prototype.hasOwnProperty.call(layout, 'sizes')) return;
        delete layout.sizes;
        saveLayout(layout);
    }

    function animateReflow(group, before) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        itemsIn(group).forEach(item => {
            const previous = before.get(item);
            if (!previous) return;
            const current = item.getBoundingClientRect();
            const x = previous.left - current.left;
            const y = previous.top - current.top;
            if (!x && !y) return;
            item.animate(
                [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }],
                { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
            );
        });
    }

    function placePlaceholder(group, placeholder, pointerX, pointerY) {
        const siblings = itemsIn(group).filter(item => item !== activeDrag.item);
        const before = new Map(siblings.map(item => [item, item.getBoundingClientRect()]));
        const columns = getComputedStyle(group).gridTemplateColumns.split(' ').length;
        let target = null;
        let insertBeforeTarget = true;

        if (columns > 1) {
            const hit = document.elementFromPoint(pointerX, pointerY)?.closest('[data-sort-item]');
            target = hit && hit.parentElement === group && hit !== activeDrag.item ? hit : null;
            if (!target && siblings.length) {
                target = siblings.reduce((closest, item) => {
                    const rect = item.getBoundingClientRect();
                    const distance = Math.hypot(pointerX - (rect.left + rect.width / 2), pointerY - (rect.top + rect.height / 2));
                    return !closest || distance < closest.distance ? { item, distance } : closest;
                }, null)?.item || null;
            }
            if (target) {
                const rect = target.getBoundingClientRect();
                insertBeforeTarget = pointerX < rect.left + rect.width / 2;
            }
        } else {
            target = siblings.find(item => pointerY < item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2) || null;
        }

        if (target && insertBeforeTarget) {
            if (placeholder.nextElementSibling !== target) group.insertBefore(placeholder, target);
        } else if (target && placeholder.previousElementSibling !== target) {
            group.insertBefore(placeholder, target.nextElementSibling);
        } else if (!target && group.lastElementChild !== placeholder) {
            group.appendChild(placeholder);
        }
        animateReflow(group, before);
    }

    function startDrag(event, handle) {
        if (event.button !== undefined && event.button !== 0) return;
        const item = handle.closest('[data-sort-item]');
        const group = item && item.parentElement;
        if (!item || !group || activeDrag) return;
        const rect = item.getBoundingClientRect();
        activeDrag = {
            pointerId: event.pointerId,
            handle,
            item,
            group,
            startX: event.clientX,
            startY: event.clientY,
            rect,
            originalStyle: item.getAttribute('style'),
            originalNextSibling: item.nextElementSibling,
            started: false,
            placeholder: null
        };
        if (event.isTrusted) root.setPointerCapture?.(event.pointerId);
    }

    function beginDrag(event) {
        const drag = activeDrag;
        if (!drag || drag.started) return;
        drag.started = true;
        drag.placeholder = document.createElement('div');
        drag.placeholder.className = 'dashboard-drag-placeholder';
        drag.placeholder.setAttribute('aria-hidden', 'true');
        const computedStyle = getComputedStyle(drag.item);
        drag.placeholder.style.height = `${drag.rect.height}px`;
        drag.placeholder.style.width = `${drag.rect.width}px`;
        drag.placeholder.style.margin = computedStyle.margin;
        drag.group.insertBefore(drag.placeholder, drag.item);
        drag.item.classList.add('is-dragging');
        drag.item.style.position = 'fixed';
        drag.item.style.left = `${drag.rect.left}px`;
        drag.item.style.top = `${drag.rect.top}px`;
        drag.item.style.width = `${drag.rect.width}px`;
        drag.item.style.height = `${drag.rect.height}px`;
        drag.item.style.margin = '0';
        drag.item.style.zIndex = '1000';
        drag.item.style.pointerEvents = 'none';
        drag.item.style.transform = `translate(${event.clientX - drag.startX}px, ${event.clientY - drag.startY}px)`;
        document.body.classList.add('dashboard-is-dragging');
    }

    function moveDrag(event) {
        const drag = activeDrag;
        if (!drag || event.pointerId !== drag.pointerId) return;
        const deltaX = event.clientX - drag.startX;
        const deltaY = event.clientY - drag.startY;
        if (!drag.started && Math.hypot(deltaX, deltaY) < 6) return;
        if (!drag.started) beginDrag(event);
        event.preventDefault();
        drag.item.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
        placePlaceholder(drag.group, drag.placeholder, event.clientX, event.clientY);
        if (event.clientY < 64) window.scrollBy(0, -12);
        else if (event.clientY > window.innerHeight - 64) window.scrollBy(0, 12);
    }

    function finishDrag(event, cancelled) {
        const drag = activeDrag;
        if (!drag || (event && event.pointerId !== drag.pointerId)) return;
        activeDrag = null;
        if (drag.started) {
            const before = new Map(itemsIn(drag.group).map(item => [item, item.getBoundingClientRect()]));
            if (cancelled) {
                drag.placeholder.remove();
                if (drag.originalNextSibling && drag.originalNextSibling.parentElement === drag.group) {
                    drag.group.insertBefore(drag.item, drag.originalNextSibling);
                } else {
                    drag.group.appendChild(drag.item);
                }
            } else {
                drag.placeholder.replaceWith(drag.item);
                saveOrder(drag.group);
            }
            drag.item.removeAttribute('style');
            if (drag.originalStyle !== null) drag.item.setAttribute('style', drag.originalStyle);
            drag.item.classList.remove('is-dragging');
            animateReflow(drag.group, before);
            drag.item.querySelectorAll('canvas').forEach(canvas => {
                const chart = typeof Chart !== 'undefined' && Chart.getChart(canvas);
                if (chart) requestAnimationFrame(() => chart.resize());
            });
        }
        document.body.classList.remove('dashboard-is-dragging');
    }

    function makeHandle(item, host, label) {
        if (!item.id) {
            const canvas = item.querySelector('canvas[id]');
            if (!canvas) return;
            item.id = `chartCard-${canvas.id}`;
        }
        item.dataset.sortItem = 'true';
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'dashboard-drag-handle';
        handle.dataset.dragHandle = 'true';
        handle.setAttribute('aria-label', `Reorganizar: ${label}`);
        handle.title = 'Arraste para reorganizar';
        handle.innerHTML = '<i class="fas fa-grip-vertical" aria-hidden="true"></i>';
        if (host) host.insertBefore(handle, host.firstChild);
    }

    function setupHandles() {
        makeHandle(document.getElementById('smartInsights'), document.getElementById('smartInsightsTitle'), 'Smart Insights');
        const slaCard = document.getElementById('statsGrid');
        if (slaCard) slaCard.dataset.sortItem = 'true';
        makeHandle(document.getElementById('filtersPanel'), document.querySelector('#filtersPanel .filters-panel-title'), 'Filtros');
        makeHandle(document.getElementById('chartsSection1'), document.querySelector('#chartsSection1 .charts-section-title'), 'Distribuição por Setores');
        makeHandle(document.getElementById('chartsSection2'), document.querySelector('#chartsSection2 .charts-section-title'), 'Top Relatores e Resolução');
        document.getElementById('chartsSection2').dataset.dragHandleOnly = 'true';
        makeHandle(document.getElementById('timelineSection'), document.querySelector('#timelineSection .timeline-box-header h3'), 'Linha do tempo');
        makeHandle(document.getElementById('setorEvolutionSection'), document.querySelector('#setorEvolutionSection .timeline-box-header h3'), 'Evolução por Setor');
        makeHandle(document.getElementById('heatmapSection'), document.querySelector('#heatmapSection .timeline-box-header h3'), 'Mapa de Calor');
        makeHandle(document.getElementById('chamadosTable'), document.querySelector('#chamadosTable .table-header-row h3'), 'Chamados filtrados');

        root.querySelectorAll('.charts-row > .chart-box').forEach(card => {
            const title = card.querySelector('h3');
            if (!title) return;
            const label = title.cloneNode(true);
            label.querySelectorAll('.info-tip').forEach(tip => tip.remove());
            makeHandle(card, title, label.textContent.trim());
            if (['chartCard-relatorChart', 'chartCard-resolucaoChart', 'chartCard-prioridadeChart'].includes(card.id)) {
                card.dataset.dragHandleOnly = 'true';
            }
        });
    }

    function moveByKeyboard(event, handle) {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const item = handle.closest('[data-sort-item]');
        const group = item && item.parentElement;
        if (!item || !group) return;
        const ordered = itemsIn(group);
        const index = ordered.indexOf(item);
        const delta = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1;
        const target = ordered[index + delta];
        if (!target) return;
        event.preventDefault();
        const before = new Map(ordered.map(element => [element, element.getBoundingClientRect()]));
        if (delta < 0) group.insertBefore(item, target);
        else group.insertBefore(target, item);
        animateReflow(group, before);
        saveOrder(group);
        handle.focus();
    }

    setupHandles();
    removeSavedSizes();
    applySavedOrder();

    root.addEventListener('pointerdown', event => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        const dragHandle = target.closest('[data-drag-handle]');
        const item = target.closest('[data-sort-item]');
        if (!item) return;
        if (item.dataset.dragHandleOnly === 'true' && !dragHandle) return;
        const interactive = target.closest('button, a, input, select, textarea, canvas, [contenteditable="true"], [role="button"], [role="slider"], .info-tip');
        if (!dragHandle && interactive) return;
        startDrag(event, dragHandle || target);
    });
    window.addEventListener('pointermove', moveDrag, { passive: false });
    window.addEventListener('pointerup', event => finishDrag(event, false));
    window.addEventListener('pointercancel', event => finishDrag(event, true));
    root.addEventListener('keydown', event => {
        const handle = event.target.closest('[data-drag-handle]');
        if (handle) moveByKeyboard(event, handle);
    });
})();
