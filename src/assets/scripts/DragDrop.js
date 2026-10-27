// DragDrop.js — reorganização do dashboard por arrastar e soltar (mouse, toque e teclado)
//
// Dois níveis de reordenação, ambos salvos automaticamente em localStorage (prefs.layoutOrder):
//   • seções → os blocos principais dentro de .dashboard-container (Insights, Monitoramento,
//              Filtros, gráficos, linha do tempo, mapa de calor e tabela)
//   • cards  → os gráficos de "Top Relatores e Resolução" e os três medidores de SLA
//              (um card só se move dentro do seu próprio grupo)
//
// Como funciona (pensado para não pesar nem quebrar os gráficos):
//   • Pointer Events — um único caminho de código para mouse, caneta e toque. A alça tem
//     touch-action:none, então só ela "captura" o dedo; o resto da página continua rolando normalmente.
//   • O item arrastado é "levantado" (position:fixed) e segue o ponteiro só via transform
//     (compositor, sem relayout). Um placeholder do mesmo tamanho ocupa o espaço no fluxo e é
//     ele — não o item real — que muda de lugar no DOM durante o arraste.
//   • Os vizinhos deslizam com animação FLIP (Web Animations API, só transform).
//   • O item real (com seus <canvas>) é movido no DOM uma única vez, ao soltar; os gráficos
//     recebem resize() logo depois.
//   • Auto-scroll nas bordas da tela, Esc cancela, setas/Home/End movem pelo teclado.

(function () {
    'use strict';

    // -------------------- Configuração --------------------
    const SECTION_IDS = ['smartInsights', 'statsGrid', 'filtersPanel', 'chartsSection1', 'chartsSection2',
        'timelineSection', 'setorEvolutionSection', 'heatmapSection', 'chamadosTable'];

    const TITLE_SELECTOR = '.smart-insights-title, .sla-title, .filters-panel-title, .charts-section-title, .timeline-box-header h3, .table-header-row h3';

    const FLIP_MS = 200;             // deslize dos vizinhos
    const DROP_MS = 200;             // item "pousando" no lugar
    const EASE = 'cubic-bezier(0.2, 0, 0, 1)';   // mesmo --ease-ui do CSS
    const DRAG_THRESHOLD = 4;        // px de movimento antes de considerar que é um arraste
    const SWAP_CAP = 120;            // px "para dentro" do vizinho (ou metade dele, o que for menor) para trocar
    const REVERSE_MIN = 40;          // px de caminho de volta exigidos para desfazer uma troca (evita vai-e-vem)
    const SWAP_COOLDOWN = 60;        // ms mínimos entre duas trocas
    const MAX_LIFT_HEIGHT = 340;     // itens mais altos (ex.: tabela) são "recortados" enquanto flutuam
    const EDGE_ZONE = 96;            // px da borda da tela que ativam o auto-scroll
    const MAX_SCROLL_SPEED = 1.4;    // px/ms na borda extrema (~1400 px/s)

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

    // -------------------- Estado --------------------
    const defaults = {};          // ordem padrão (a do HTML) de cada grupo, capturada antes de aplicar a salva
    const anims = new WeakMap();  // animação FLIP em andamento por elemento
    let session = null;           // interação em curso (do clique na alça até soltar)
    let busy = false;             // animação de "pousar" em andamento
    let liveRegion = null;

    // -------------------- Utilidades --------------------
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

    // Gráficos Chart.js medem o contêiner via ResizeObserver; depois de mover um <canvas> no DOM
    // pedimos um resize explícito para garantir que nenhum fique com o tamanho antigo.
    function resizeChartsIn(el) {
        if (typeof Chart === 'undefined' || typeof Chart.getChart !== 'function') return;
        requestAnimationFrame(() => {
            el.querySelectorAll('canvas').forEach(canvas => {
                const chart = Chart.getChart(canvas);
                if (chart) chart.resize();
            });
        });
    }

    // -------------------- Persistência --------------------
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
        } catch (e) { /* localStorage indisponível (modo privado/cota): a ordem só não persiste */ }
    }

    // Aplica uma ordem (lista de ids) ao grupo. Ids desconhecidos são ignorados e itens novos,
    // que não estavam na ordem salva, vão para o fim. Retorna true se algo mudou de lugar.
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

    // -------------------- Alças --------------------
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

    // Antecessores com overflow ≠ visible, transform, filter etc. recortam um filho position:fixed
    // (ou o tornam relativo a eles). Ex.: .charts-section-content tem overflow:hidden + translateY(0).
    // Durante o arraste esses efeitos são neutralizados e restaurados exatamente ao final.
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
                if (cs.display === 'block') set('display', 'flow-root');   // mantém o contexto de formatação (sem colapso de margens)
                set('overflow', 'visible');
            }
        }
        return function restore() {
            touched.forEach(([n, style]) => { if (style === null) n.removeAttribute('style'); else n.setAttribute('style', style); });
        };
    }

    // -------------------- FLIP --------------------
    function cancelAnim(el) {
        const a = anims.get(el);
        if (a) { a.cancel(); anims.delete(el); }
    }

    // Executa `mutate` (que muda a ordem no DOM) animando todos os `kids` do lugar antigo ao novo.
    // Devolve os retângulos de LAYOUT finais (sem transform), úteis para decidir trocas de forma estável.
    function flip(kids, mutate) {
        const first = kids.map(k => k.getBoundingClientRect());   // posição visual atual (inclui animações em curso)
        kids.forEach(cancelAnim);
        mutate();
        const last = kids.map(k => k.getBoundingClientRect());     // posição final de layout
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

    // As decisões de troca usam posições de layout (sem a animação FLIP em andamento), guardadas em
    // coordenadas de página — assim o auto-scroll não as invalida. Sem isso, logo após uma troca o
    // vizinho "parece" ainda estar no lugar antigo e a decisão oscilava (vai-e-vem).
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

    // -------------------- Arraste (ponteiro) --------------------
    function onHandlePointerDown(e) {
        if (session || busy || !e.isPrimary) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const handle = e.currentTarget;
        const item = handle.parentElement;
        const group = item && groupByKey(item.getAttribute('data-dnd-group'));
        if (!group) return;
        e.preventDefault();   // sem seleção de texto nem foco "roubado" durante o arraste
        session = {
            handle, item, group,
            pointerId: e.pointerId, pointerType: e.pointerType,
            startX: e.clientX, startY: e.clientY, px: e.clientX, py: e.clientY,
            active: false
        };
        try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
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
            finish(false);   // cancela: o item volta ao lugar de origem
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

        // Placeholder: casca vazia com as mesmas classes (herda margens/grid) e a altura do item.
        const ph = el.cloneNode(false);
        ['id', 'role', 'aria-labelledby', 'aria-busy', 'data-dnd-group', 'tabindex', 'style'].forEach(a => ph.removeAttribute(a));
        ph.classList.remove('dnd-item', 'dnd-item-section', 'dnd-item-card');
        ph.classList.add('dnd-placeholder');
        ph.setAttribute('aria-hidden', 'true');
        ph.style.height = rect.height + 'px';
        container.insertBefore(ph, el);
        s.ph = ph;

        // Levanta o item: fixed + transform (o translate segue o ponteiro; a escala vem do CSS).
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
        // Se algum antecessor ainda fosse o bloco de contenção do fixed, medimos e compensamos o desvio.
        const placed = el.getBoundingClientRect();
        s.fixX = placed.left - rect.left;
        s.fixY = placed.top - rect.top;
        el.classList.add('dnd-lifted-on');   // inicia a transição de escala/sombra

        root.classList.add('dnd-dragging');
        s.prevScrollBehavior = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';   // o CSS usa scroll-behavior:smooth, que deixaria o auto-scroll "borrachudo"
        window.addEventListener('touchmove', blockTouchScroll, { passive: false });
        if (s.pointerType !== 'mouse' && navigator.vibrate) { try { navigator.vibrate(8); } catch (err) { /* ok */ } }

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
            s.dirty = result !== 'none';   // 'swapped'/'blocked' → reavalia no próximo quadro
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

    // Trava anti vai-e-vem: desfazer a última troca exige o ponteiro andar de volta REVERSE_MIN px
    // no eixo da nova troca (sem isso, vizinhos altos fariam o placeholder oscilar).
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

    // Decide se o placeholder deve passar para o outro lado de algum vizinho sob o ponteiro.
    // Retorna 'swapped', 'blocked' (condição atendida, mas em espera) ou 'none'.
    function trySwap(s, now) {
        const kids = swapSiblings(s);
        const phIndex = kids.indexOf(s.ph);
        if (phIndex === -1 || kids.length < 2) return 'none';
        const rects = kids.map(k => layoutRect(s, k));
        const phRect = rects[phIndex];
        // Ponteiro preso à janela: arrastar para fora dela (ou para a borda) continua valendo.
        const px = clamp(s.px, 0, window.innerWidth - 1);
        const py = clamp(s.py, 0, window.innerHeight - 1);

        for (let i = 0; i < kids.length; i++) {
            if (i === phIndex) continue;
            const r = rects[i];
            if (px < r.left || px > r.right || py < r.top || py > r.bottom) continue;

            const forward = i > phIndex;
            const overlapY = Math.min(r.bottom, phRect.bottom) - Math.max(r.top, phRect.top);
            const sameRow = overlapY > Math.min(r.height, phRect.height) * 0.5;   // mesma linha → eixo X; senão → eixo Y
            const size = sameRow ? r.width : r.height;
            const into = sameRow ? (forward ? px - r.left : r.right - px)
                                 : (forward ? py - r.top : r.bottom - py);
            // O ponteiro precisa entrar o bastante no vizinho (metade dele, no máximo SWAP_CAP px).
            if (into < Math.min(size * 0.5, SWAP_CAP)) return 'none';

            const dir = forward ? 1 : -1;
            if (reverseBlocked(s, dir, sameRow, px, py)) return 'none';
            if (now - s.lastSwapT < SWAP_COOLDOWN) return 'blocked';
            return commitMove(s, kids, () => {
                s.container.insertBefore(s.ph, forward ? kids[i].nextElementSibling : kids[i]);
            }, dir, px, py, now);
        }

        // Fora de todos os vizinhos: se o ponteiro passou das extremidades da lista, o placeholder
        // vai para o fim/início (ex.: soltar abaixo do último bloco ou à direita do último card).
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
        try { s.handle.releasePointerCapture(s.pointerId); } catch (err) { /* ok */ }
        if (!s.active) return;   // foi só um clique/toque na alça
        cancelAnimationFrame(s.raf);
        drop(s, commit);
    }

    function drop(s, commit) {
        busy = true;
        const el = s.item, ph = s.ph, container = s.container, group = s.group;

        if (!commit) {
            // Esc: o item real nunca saiu da sua posição no DOM, então basta recolocar o placeholder antes dele.
            flip(swapSiblings(s), () => container.insertBefore(ph, el));
        }
        cancelAnim(ph);
        const target = ph.getBoundingClientRect();   // posição final de layout do slot
        el.classList.remove('dnd-lifted-on');         // escala e sombra voltam ao normal (transição CSS)

        let done = false;
        let anim = null;
        const finalize = () => {
            if (done) return;
            done = true;
            if (anim) anim.cancel();
            if (ph.nextElementSibling !== el) container.insertBefore(el, ph);   // um único movimento do item real no DOM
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
        setTimeout(finalize, DROP_MS + 150);   // rede de segurança (aba em segundo plano, animações pausadas…)
    }

    // -------------------- Teclado --------------------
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
        handle.focus({ preventScroll: true });   // mover o nó no DOM tira o foco do botão
        if (item.scrollIntoView) item.scrollIntoView({ block: 'nearest' });
        announce(group.labelOf(item) + ' movido para a posição ' + (to + 1) + ' de ' + items.length + '.');
    }

    // -------------------- API pública --------------------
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
        } catch (e) { /* ok */ }
        announce(changedAny ? 'Layout restaurado para a ordem padrão.' : 'O layout já está na ordem padrão.');
    }

    // Idempotente: captura a ordem padrão, aplica a ordem salva e (re)cria as alças. Também é
    // chamada pelo SlaMonitor.js depois de montar os medidores (o #statsGrid é recriado via innerHTML).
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
