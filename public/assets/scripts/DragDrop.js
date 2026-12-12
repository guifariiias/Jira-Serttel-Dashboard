
(function () {
    'use strict';

    const SECTION_IDS = ['smartInsights', 'statsGrid', 'filtersPanel', 'chartsSection1', 'chartsSection2',
        'timelineSection', 'setorEvolutionSection', 'heatmapSection', 'chamadosTable'];

    const TITLE_SELECTOR = '.smart-insights-title, .sla-title, .filters-panel-title, .charts-section-title, .timeline-box-header h3, .table-header-row h3';

    const FLIP_MS = 200;
    const DROP_MS = 200;
    const EASE = 'cubic-bezier(0.2, 0, 0, 1)';
    const DRAG_THRESHOLD = 4;
    const SWAP_CAP = 120;
    const REVERSE_MIN = 40;
    const SWAP_COOLDOWN = 60;
    const MAX_LIFT_HEIGHT = 340;
    const EDGE_ZONE = 96;
    const MAX_SCROLL_SPEED = 1.4;

    const GROUPS = [
        {
            key: 'sections', kind: 'section',
            container: () => document.querySelector('.dashboard-container'),
            isItem: el => SECTION_IDS.indexOf(el.id) !== -1,
            idOf: el => el.id,
            labelOf: el => cleanText(el.querySelector(TITLE_SELECTOR)) || 'seção'
        },
        {
            key: 'charts', kind: 'card',
            container: () => document.querySelector('#chartsSection2 .charts-row'),
            isItem: el => el.classList.contains('chart-box'),
            idOf: el => { const c = el.querySelector('canvas'); return c ? c.id : null; },
            labelOf: el => cleanText(el.querySelector('h3')) || 'gráfico'
        },
        {
            key: 'sla', kind: 'card',
            container: () => document.getElementById('slaGauges'),
            isItem: el => el.classList.contains('sla-gauge'),
            idOf: el => el.getAttribute('data-level'),
            labelOf: el => cleanText(el.querySelector('.sla-legend')) || 'indicador'
        }
    ];

    const HANDLE_SVG = '<svg viewBox="0 0 14 9" aria-hidden="true" focusable="false">' +
        '<circle cx="2" cy="2" r="1.3"/><circle cx="7" cy="2" r="1.3"/><circle cx="12" cy="2" r="1.3"/>' +
        '<circle cx="2" cy="7" r="1.3"/><circle cx="7" cy="7" r="1.3"/><circle cx="12" cy="7" r="1.3"/></svg>';

    const defaults = {};
    const anims = new WeakMap();
    let session = null;
    let busy = false;
    let liveRegion = null;

    const root = document.documentElement;
    const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
    const ramp = t => { const c = clamp(t, 0, 1); return c * c; };

    function cleanText(node) {
        if (!node) return '';
        const copy = node.cloneNode(true);
        copy.querySelectorAll('.info-tip, .dnd-handle').forEach(n => n.remove());
        return copy.textContent.replace(/\s+/g, ' ').trim();
    }

    function groupByKey(key) { return GROUPS.find(g => g.key === key) || null; }

    function getItems(group) {
        const container = group.container();
        if (!container) return [];
        return Array.from(container.children).filter(el => group.isItem(el) && !el.classList.contains('dnd-placeholder'));
    }

    function readOrder(group) { return getItems(group).map(group.idOf); }

    function announce(message) {
        if (!liveRegion) return;
        liveRegion.textContent = '';
        setTimeout(() => { liveRegion.textContent = message; }, 30);
    }

    function hideGlobalTooltip() {
        const tip = document.getElementById('jsTooltip');
        if (tip) tip.classList.remove('active');
    }

    function resizeChartsIn(el) {
        if (typeof Chart === 'undefined' || typeof Chart.getChart !== 'function') return;
        requestAnimationFrame(() => {
            el.querySelectorAll('canvas').forEach(canvas => {
                const chart = Chart.getChart(canvas);
                if (chart) chart.resize();
            });
        });
    }

    function readSavedOrder(key) {
        try {
            const prefs = getPrefs();
            const order = prefs && prefs.layoutOrder && prefs.layoutOrder[key];
            return Array.isArray(order) ? order : null;
        } catch (e) { return null; }
    }

    function saveOrder(group) {
        try {
            const prefs = getPrefs();
            const layout = (prefs.layoutOrder && typeof prefs.layoutOrder === 'object') ? prefs.layoutOrder : {};
            layout[group.key] = readOrder(group);
            prefs.layoutOrder = layout;
            savePrefs(prefs);
        } catch (e) {   }
    }

    function applyOrder(group, order) {
        const container = group.container();
        if (!container || !Array.isArray(order)) return false;
        const items = getItems(group);
        if (items.length < 2) return false;
        const byId = new Map(items.map(el => [group.idOf(el), el]));
        const wanted = [];
        order.forEach(id => { if (byId.has(id) && wanted.indexOf(id) === -1) wanted.push(id); });
        byId.forEach((el, id) => { if (wanted.indexOf(id) === -1) wanted.push(id); });
        const current = items.map(group.idOf);
        if (wanted.every((id, i) => id === current[i])) return false;
        const ref = items[items.length - 1].nextSibling;
        wanted.forEach(id => container.insertBefore(byId.get(id), ref));
        return true;
    }

    function ensureHandles(group) {
        const items = getItems(group);
        const enabled = items.length > 1;
        items.forEach(el => {
            let handle = el.querySelector(':scope > .dnd-handle');
            if (!enabled) {
                if (handle) handle.remove();
                el.classList.remove('dnd-item', 'dnd-item-section', 'dnd-item-card');
                return;
            }
            el.classList.add('dnd-item', 'dnd-item-' + group.kind);
            el.setAttribute('data-dnd-group', group.key);
            if (handle) return;
            handle = document.createElement('button');
            handle.type = 'button';
            handle.className = 'dnd-handle';
            handle.setAttribute('data-tip', 'Arraste para reorganizar');
            handle.setAttribute('aria-label', 'Reordenar ' + group.labelOf(el) + '. Use as setas do teclado para mover.');
            handle.innerHTML = HANDLE_SVG;
            handle.addEventListener('pointerdown', onHandlePointerDown);
            handle.addEventListener('keydown', onHandleKeyDown);
            handle.addEventListener('contextmenu', e => e.preventDefault());
            handle.addEventListener('dragstart', e => e.preventDefault());
            el.appendChild(handle);
        });
    }

    function unclipAncestors(from) {
        const touched = [];
        for (let n = from; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
            const cs = getComputedStyle(n);
            const containing = cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' ||
                (cs.backdropFilter && cs.backdropFilter !== 'none') || /transform|filter|perspective/.test(cs.willChange) ||
                /paint|layout|strict|content/.test(cs.contain);
            const clips = cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
            if (!containing && !clips) continue;
            touched.push([n, n.getAttribute('style')]);
            const set = (prop, value) => n.style.setProperty(prop, value, 'important');
            set('transition', 'none');
            if (containing) {
                set('transform', 'none'); set('filter', 'none'); set('perspective', 'none');
                set('backdrop-filter', 'none'); set('will-change', 'auto'); set('contain', 'none');
            }
            if (clips) {
                if (cs.display === 'block') set('display', 'flow-root');
                set('overflow', 'visible');
            }
        }
        return function restore() {
            touched.forEach(([n, style]) => { if (style === null) n.removeAttribute('style'); else n.setAttribute('style', style); });
        };
    }

    function cancelAnim(el) {
        const a = anims.get(el);
        if (a) { a.cancel(); anims.delete(el); }
    }

    function flip(kids, mutate) {
        const first = kids.map(k => k.getBoundingClientRect());
        kids.forEach(cancelAnim);
        mutate();
        const last = kids.map(k => k.getBoundingClientRect());
        if (!reducedMotion()) {
            kids.forEach((k, i) => {
                const dx = first[i].left - last[i].left;
                const dy = first[i].top - last[i].top;
                if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
                const anim = k.animate(
                    [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(0,0)' }],
                    { duration: FLIP_MS, easing: EASE }
                );
                anims.set(k, anim);
                const clear = () => { if (anims.get(k) === anim) anims.delete(k); };
                anim.onfinish = clear;
                anim.oncancel = clear;
            });
        }
        return last;
    }

    function snapshotLayout(s, kids, rects) {
        const sx = window.scrollX, sy = window.scrollY;
        s.layout = new Map();
        kids.forEach((k, i) => {
            const r = rects[i];
            s.layout.set(k, { left: r.left + sx, right: r.right + sx, top: r.top + sy, bottom: r.bottom + sy, width: r.width, height: r.height });
        });
    }

    function layoutRect(s, el) {
        const c = s.layout && s.layout.get(el);
        if (!c) return el.getBoundingClientRect();
        const sx = window.scrollX, sy = window.scrollY;
        return { left: c.left - sx, right: c.right - sx, top: c.top - sy, bottom: c.bottom - sy, width: c.width, height: c.height };
    }

    function onHandlePointerDown(e) {
        if (session || busy || !e.isPrimary) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const handle = e.currentTarget;
        const item = handle.parentElement;
        const group = item && groupByKey(item.getAttribute('data-dnd-group'));
        if (!group) return;
        e.preventDefault();
        session = {
            handle, item, group,
            pointerId: e.pointerId, pointerType: e.pointerType,
            startX: e.clientX, startY: e.clientY, px: e.clientX, py: e.clientY,
            active: false
        };
        try { handle.setPointerCapture(e.pointerId); } catch (err) {   }
        window.addEventListener('pointermove', onPointerMove, { passive: false });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerCancel);
        window.addEventListener('keydown', onKeyDownWhileDragging);
        window.addEventListener('blur', onWindowBlur);
    }

    function detachWindowListeners() {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('keydown', onKeyDownWhileDragging);
        window.removeEventListener('blur', onWindowBlur);
        window.removeEventListener('touchmove', blockTouchScroll);
    }

    function blockTouchScroll(e) { if (e.cancelable) e.preventDefault(); }

    function onPointerMove(e) {
        if (!session || e.pointerId !== session.pointerId) return;
        session.px = e.clientX;
        session.py = e.clientY;
        if (!session.active) {
            if (Math.hypot(session.px - session.startX, session.py - session.startY) < DRAG_THRESHOLD) return;
            startDrag(session);
        }
        if (e.cancelable) e.preventDefault();
    }

    function onPointerUp(e) {
        if (!session || e.pointerId !== session.pointerId) return;
        session.px = e.clientX;
        session.py = e.clientY;
        finish(true);
    }

    function onPointerCancel(e) {
        if (!session || e.pointerId !== session.pointerId) return;
        finish(true);
    }

    function onWindowBlur() { finish(true); }

    function onKeyDownWhileDragging(e) {
        if (e.key === 'Escape' && session && session.active) {
            e.preventDefault();
            finish(false);
        }
    }

    function startDrag(s) {
        const el = s.item;
        const group = s.group;
        const container = el.parentElement;
        s.active = true;
        s.container = container;
        s.initialOrder = readOrder(group);
        s.inlineStyle = el.getAttribute('style');
        s.restoreAncestors = unclipAncestors(container);

        const rect = el.getBoundingClientRect();
        s.rect = rect;
        s.grabX = clamp(s.startX - rect.left, 0, rect.width);
        s.liftH = Math.min(rect.height, MAX_LIFT_HEIGHT);
        s.clipped = s.liftH < rect.height;
        s.grabY = clamp(s.startY - rect.top, 0, s.liftH - (s.clipped ? 16 : 0));
        const topbar = document.querySelector('.topbar');
        s.topInset = topbar ? Math.max(0, topbar.getBoundingClientRect().bottom) : 0;

        hideGlobalTooltip();
        const selection = window.getSelection && window.getSelection();
        if (selection && selection.removeAllRanges) selection.removeAllRanges();

        const ph = el.cloneNode(false);
        ['id', 'role', 'aria-labelledby', 'aria-busy', 'data-dnd-group', 'tabindex', 'style'].forEach(a => ph.removeAttribute(a));
        ph.classList.remove('dnd-item', 'dnd-item-section', 'dnd-item-card');
        ph.classList.add('dnd-placeholder');
        ph.setAttribute('aria-hidden', 'true');
        ph.style.height = rect.height + 'px';
        container.insertBefore(ph, el);
        s.ph = ph;

        el.classList.add('dnd-lifted');
        if (s.clipped) el.classList.add('dnd-lifted-clipped');
        const st = el.style;
        st.position = 'fixed';
        st.left = '0';
        st.top = '0';
        st.width = rect.width + 'px';
        st.height = s.liftH + 'px';
        st.margin = '0';
        st.transformOrigin = s.grabX + 'px ' + s.grabY + 'px';
        st.transform = 'translate3d(' + rect.left + 'px,' + rect.top + 'px,0)';
        const placed = el.getBoundingClientRect();
        s.fixX = placed.left - rect.left;
        s.fixY = placed.top - rect.top;
        el.classList.add('dnd-lifted-on');

        root.classList.add('dnd-dragging');
        s.prevScrollBehavior = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.addEventListener('touchmove', blockTouchScroll, { passive: false });
        if (s.pointerType !== 'mouse' && navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {   } }

        s.tx = null; s.ty = null;
        s.dirty = true;
        s.lastSwap = null;
        s.lastSwapT = 0;
        s.lastTick = performance.now();
        const kids = swapSiblings(s);
        snapshotLayout(s, kids, kids.map(k => k.getBoundingClientRect()));
        s.raf = requestAnimationFrame(tick);
    }

    function tick(now) {
        const s = session;
        if (!s || !s.active) return;
        const dt = Math.min(now - s.lastTick, 50);
        s.lastTick = now;

        if (autoScroll(s, dt)) s.dirty = true;

        const tx = s.px - s.grabX - s.fixX;
        const ty = s.py - s.grabY - s.fixY;
        if (tx !== s.tx || ty !== s.ty) {
            s.item.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
            s.tx = tx;
            s.ty = ty;
            s.dirty = true;
        }

        if (s.dirty) {
            const result = trySwap(s, now);
            s.dirty = result !== 'none';
        }
        s.raf = requestAnimationFrame(tick);
    }

    function autoScroll(s, dt) {
        const vh = window.innerHeight;
        let v = 0;
        if (s.py < s.topInset + EDGE_ZONE) v = -ramp((s.topInset + EDGE_ZONE - s.py) / EDGE_ZONE);
        else if (s.py > vh - EDGE_ZONE) v = ramp((s.py - (vh - EDGE_ZONE)) / EDGE_ZONE);
        if (!v) return false;
        const before = window.scrollY;
        window.scrollBy(0, v * dt * MAX_SCROLL_SPEED);
        return window.scrollY !== before;
    }

    function swapSiblings(s) {
        return Array.from(s.container.children).filter(c => c !== s.item && (c === s.ph || s.group.isItem(c)));
    }

    function reverseBlocked(s, dir, horizontal, px, py) {
        const last = s.lastSwap;
        if (!last || last.dir !== -dir) return false;
        return (horizontal ? px - last.px : py - last.py) * dir < REVERSE_MIN;
    }

    function commitMove(s, kids, mutate, dir, px, py, now) {
        const rects = flip(kids, mutate);
        snapshotLayout(s, kids, rects);
        s.lastSwap = { dir, px, py };
        s.lastSwapT = now;
        return 'swapped';
    }

    function trySwap(s, now) {
        const kids = swapSiblings(s);
        const phIndex = kids.indexOf(s.ph);
        if (phIndex === -1 || kids.length < 2) return 'none';
        const rects = kids.map(k => layoutRect(s, k));
        const phRect = rects[phIndex];
        const px = clamp(s.px, 0, window.innerWidth - 1);
        const py = clamp(s.py, 0, window.innerHeight - 1);

        for (let i = 0; i < kids.length; i++) {
            if (i === phIndex) continue;
            const r = rects[i];
            if (px < r.left || px > r.right || py < r.top || py > r.bottom) continue;

            const forward = i > phIndex;
            const overlapY = Math.min(r.bottom, phRect.bottom) - Math.max(r.top, phRect.top);
            const sameRow = overlapY > Math.min(r.height, phRect.height) * 0.5;
            const size = sameRow ? r.width : r.height;
            const into = sameRow ? (forward ? px - r.left : r.right - px)
                                 : (forward ? py - r.top : r.bottom - py);
            if (into < Math.min(size * 0.5, SWAP_CAP)) return 'none';

            const dir = forward ? 1 : -1;
            if (reverseBlocked(s, dir, sameRow, px, py)) return 'none';
            if (now - s.lastSwapT < SWAP_COOLDOWN) return 'blocked';
            return commitMove(s, kids, () => {
                s.container.insertBefore(s.ph, forward ? kids[i].nextElementSibling : kids[i]);
            }, dir, px, py, now);
        }

        const firstR = rects[0], lastR = rects[kids.length - 1];
        const singleRow = rects.every(r => Math.abs(r.top - firstR.top) < 4);
        let toEnd = false, toStart = false;
        if (singleRow) {
            toEnd = px > lastR.right;
            toStart = px < firstR.left;
        } else {
            toEnd = py > lastR.bottom;
            toStart = py < firstR.top;
        }
        if (toEnd && kids[kids.length - 1] !== s.ph) {
            if (reverseBlocked(s, 1, singleRow, px, py)) return 'none';
            if (now - s.lastSwapT < SWAP_COOLDOWN) return 'blocked';
            return commitMove(s, kids, () => {
                s.container.insertBefore(s.ph, kids[kids.length - 1].nextElementSibling);
            }, 1, px, py, now);
        }
        if (toStart && kids[0] !== s.ph) {
            if (reverseBlocked(s, -1, singleRow, px, py)) return 'none';
            if (now - s.lastSwapT < SWAP_COOLDOWN) return 'blocked';
            return commitMove(s, kids, () => {
                s.container.insertBefore(s.ph, kids[0]);
            }, -1, px, py, now);
        }
        return 'none';
    }

    function finish(commit) {
        const s = session;
        if (!s) return;
        session = null;
        detachWindowListeners();
        try { s.handle.releasePointerCapture(s.pointerId); } catch (err) {   }
        if (!s.active) return;
        cancelAnimationFrame(s.raf);
        drop(s, commit);
    }

    function drop(s, commit) {
        busy = true;
        const el = s.item, ph = s.ph, container = s.container, group = s.group;

        if (!commit) {
            flip(swapSiblings(s), () => container.insertBefore(ph, el));
        }
        cancelAnim(ph);
        const target = ph.getBoundingClientRect();
        el.classList.remove('dnd-lifted-on');

        let done = false;
        let anim = null;
        const finalize = () => {
            if (done) return;
            done = true;
            if (anim) anim.cancel();
            if (ph.nextElementSibling !== el) container.insertBefore(el, ph);
            ph.remove();
            el.classList.remove('dnd-lifted', 'dnd-lifted-on', 'dnd-lifted-clipped');
            if (s.inlineStyle === null) el.removeAttribute('style'); else el.setAttribute('style', s.inlineStyle);
            s.restoreAncestors();
            root.classList.remove('dnd-dragging');
            root.style.scrollBehavior = s.prevScrollBehavior;
            busy = false;

            const order = readOrder(group);
            const changed = order.length !== s.initialOrder.length || order.some((id, i) => id !== s.initialOrder[i]);
            if (changed) {
                saveOrder(group);
                announce(group.labelOf(el) + ' movido para a posição ' + (order.indexOf(group.idOf(el)) + 1) + ' de ' + order.length + '.');
                resizeChartsIn(el);
            }
        };

        if (reducedMotion()) { finalize(); return; }
        const toX = target.left - s.fixX;
        const toY = target.top - s.fixY;
        const from = { transform: el.style.transform };
        const to = { transform: 'translate3d(' + toX + 'px,' + toY + 'px,0)' };
        if (s.clipped) { from.height = s.liftH + 'px'; to.height = s.rect.height + 'px'; }
        anim = el.animate([from, to], { duration: DROP_MS, easing: EASE, fill: 'forwards' });
        anim.onfinish = finalize;
        setTimeout(finalize, DROP_MS + 150);
    }

    function onHandleKeyDown(e) {
        if (session || busy) return;
        const handle = e.currentTarget;
        const item = handle.parentElement;
        const group = item && groupByKey(item.getAttribute('data-dnd-group'));
        if (!group) return;

        const items = getItems(group);
        const idx = items.indexOf(item);
        let to;
        switch (e.key) {
            case 'ArrowUp': case 'ArrowLeft': to = idx - 1; break;
            case 'ArrowDown': case 'ArrowRight': to = idx + 1; break;
            case 'Home': to = 0; break;
            case 'End': to = items.length - 1; break;
            default: return;
        }
        e.preventDefault();
        to = clamp(to, 0, items.length - 1);
        if (to === idx) return;

        const container = item.parentElement;
        flip(items, () => container.insertBefore(item, to > idx ? items[to].nextSibling : items[to]));
        saveOrder(group);
        resizeChartsIn(item);
        handle.focus({ preventScroll: true });
        if (item.scrollIntoView) item.scrollIntoView({ block: 'nearest' });
        announce(group.labelOf(item) + ' movido para a posição ' + (to + 1) + ' de ' + items.length + '.');
    }

    function resetLayout() {
        if (session || busy) return;
        let changedAny = false;
        GROUPS.forEach(group => {
            const def = defaults[group.key];
            const container = group.container();
            if (!def || !container) return;
            const items = getItems(group);
            let changed = false;
            flip(items, () => { changed = applyOrder(group, def); });
            if (changed) { changedAny = true; items.forEach(resizeChartsIn); }
        });
        try {
            const prefs = getPrefs();
            delete prefs.layoutOrder;
            savePrefs(prefs);
        } catch (e) {   }
        announce(changedAny ? 'Layout restaurado para a ordem padrão.' : 'O layout já está na ordem padrão.');
    }

    function refresh() {
        GROUPS.forEach(group => {
            if (!group.container()) return;
            if (!defaults[group.key] && getItems(group).length) {
                defaults[group.key] = readOrder(group);
                const saved = readSavedOrder(group.key);
                if (saved) applyOrder(group, saved);
            }
            ensureHandles(group);
        });
    }

    function init() {
        liveRegion = document.createElement('div');
        liveRegion.className = 'dnd-sr-only';
        liveRegion.setAttribute('role', 'status');
        liveRegion.setAttribute('aria-live', 'polite');
        document.body.appendChild(liveRegion);
        refresh();
    }

    window.DashboardDnD = { init, refresh, resetLayout };
    init();
})();
