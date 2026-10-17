// SlaMonitor.js — Monitoramento de SLA (termômetros circulares de urgência)
//
// O que os percentuais significam:
//   A base de chamados NÃO possui prazo de SLA, data-limite ou vencimento (campos disponíveis:
//   chave, resumo, setor, relator, prioridade, resolucao, criado, atualizado). Por isso os
//   indicadores representam a DISTRIBUIÇÃO DE URGÊNCIA: percentual = chamados do nível ÷ total
//   de chamados classificados (Crítico + Alta + Médio + Baixo) no período. Não é % de SLA cumprido.
//   Se a base passar a ter prazos, basta trocar slaComputeSummary() — o restante (SVG, estados,
//   animação) não depende da regra de cálculo.
//
// Depende de: State.js (allIssues, config), Filters.js (getFilteredData via ChartManager.js),
//   ChartManager.js (fmtPct, pluralChamados), UIPrefs.js (getPrefs/savePrefs via saveUIPrefs).

    // Mapeamento prioridade -> nível de urgência. As chaves são normalizadas (minúsculas, sem acento).
    // 'Crítico' também respeita config.criticalPriorities (definido por mês) para não divergir do resto do dashboard.
    const SLA_LEVELS = [
        { key: 'critical', label: 'Crítico + Alta', singular: 'chamado crítico ou de alta prioridade', plural: 'chamados críticos ou de alta prioridade', icon: 'fa-circle-exclamation' },
        { key: 'medium',   label: 'Médio',   singular: 'chamado de urgência média', plural: 'chamados de urgência média', icon: 'fa-circle-minus' },
        { key: 'low',      label: 'Baixo',   singular: 'chamado de baixa urgência', plural: 'chamados de baixa urgência', icon: 'fa-circle-check' }
    ];
    const SLA_PRIORITY_MAP = {
        'gravissima': 'critical', 'critica': 'critical',
        'alta': 'critical', 'media': 'medium',
        'baixa': 'low', 'trivial': 'low'
    };
    const SLA_PERIODS = [
        { value: 'all', label: 'Todo o Período', days: 0 },
        { value: '30d', label: 'Últimos 30 dias',     days: 30 },
        { value: '7d',  label: 'Últimos 7 dias',      days: 7 },
        { value: '1d',  label: 'Último dia',          days: 1 }
    ];
    const SLA_RING_GAP = 5;       // % do círculo deixado como separação entre início e fim do arco
    const SLA_COUNT_MS = 650;     // duração da animação do número (arco usa CSS, 650ms)

    let slaPeriod = 'all';
    let slaBuilt = false;
    const slaCountTweens = new WeakMap();

    function slaNormalize(text) {
        return String(text === null || text === undefined ? '' : text)
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    }
    function slaEscape(text) {
        return String(text === null || text === undefined ? '' : text)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function slaReducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function slaLevelOf(issue) {
        if (!issue) return null;
        if (config.criticalPriorities && config.criticalPriorities.has(issue.prioridade)) return 'critical';
        return SLA_PRIORITY_MAP[slaNormalize(issue.prioridade)] || null;
    }

    // Remove duplicados pela chave (mantém a ocorrência mais recentemente atualizada).
    function slaDedupe(issues) {
        const byKey = new Map();
        const noKey = [];
        issues.forEach(i => {
            if (!i) return;
            const k = i.chave && String(i.chave).trim();
            if (!k) { noKey.push(i); return; }
            const prev = byKey.get(k);
            if (!prev || String(i.atualizado || '') > String(prev.atualizado || '')) byKey.set(k, i);
        });
        return [...byKey.values(), ...noKey];
    }

    function slaParseDay(str) {
        if (!str || !/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
        const d = new Date(str.slice(0, 10) + 'T00:00:00');
        return isNaN(d.getTime()) ? null : d;
    }

    // Janela relativa ao chamado mais recente da base filtrada (a base é histórica por mês,
    // então "hoje" não serve de âncora). A planilha só tem datas, sem hora: "Último dia" = dia da
    // criação mais recente.
    function slaApplyPeriod(issues, periodValue) {
        const period = SLA_PERIODS.find(p => p.value === periodValue) || SLA_PERIODS[0];
        if (!period.days) return { issues, anchor: null, from: null };
        let anchor = null;
        issues.forEach(i => { const d = slaParseDay(i.criado); if (d && (!anchor || d > anchor)) anchor = d; });
        if (!anchor) return { issues: [], anchor: null, from: null };
        const from = new Date(anchor);
        from.setDate(from.getDate() - (period.days - 1));
        const inWindow = issues.filter(i => { const d = slaParseDay(i.criado); return d && d >= from && d <= anchor; });
        return { issues: inWindow, anchor, from };
    }

    function slaComputeSummary(filteredIssues, periodValue) {
        const unique = slaDedupe(filteredIssues);
        const win = slaApplyPeriod(unique, periodValue);
        const levels = {};
        SLA_LEVELS.forEach(l => { levels[l.key] = { count: 0, open: 0, pct: 0 }; });
        let unclassified = 0;
        win.issues.forEach(i => {
            const lv = slaLevelOf(i);
            if (!lv) { unclassified++; return; }
            levels[lv].count++;
            if (!(config.resolvedTypes && config.resolvedTypes.has(i.resolucao))) levels[lv].open++;
        });
        const classified = SLA_LEVELS.reduce((acc, l) => acc + levels[l.key].count, 0);
        SLA_LEVELS.forEach(l => { levels[l.key].pct = classified > 0 ? (levels[l.key].count / classified) * 100 : 0; });
        return { levels, classified, unclassified, total: win.issues.length, anchor: win.anchor, from: win.from };
    }

    // ---------- DOM ----------
    function slaGaugeMarkup(level) {
        return `
            <div class="sla-gauge sla-${level.key}" data-level="${level.key}" role="group">
                <div class="sla-ring-wrap" role="img" aria-label="${level.label}">
                    <svg class="sla-ring" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
                        <circle class="sla-ring-track" cx="60" cy="60" r="52" pathLength="100"></circle>
                        <circle class="sla-ring-arc" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="0 100" stroke-dashoffset="-${SLA_RING_GAP / 2}"></circle>
                    </svg>
                    <div class="sla-ring-center">
                        <span class="sla-percent" data-value="0">0%</span>
                        <span class="sla-legend"><span class="sla-dot"></span>${level.label}</span>
                    </div>
                </div>
                <div class="sla-gauge-foot">
                    <span class="sla-foot-main"><i class="fas ${level.icon}" aria-hidden="true"></i><span class="sla-foot-text">0 ${level.plural}</span></span>
                    <span class="sla-foot-sub"></span>
                </div>
            </div>`;
    }

    function slaBuild() {
        const host = document.getElementById('statsGrid');
        if (!host) return false;
        const options = SLA_PERIODS.map(p => `<option value="${p.value}">${p.label}</option>`).join('');
        host.innerHTML = `
            <div class="sla-header">
                <div class="sla-heading">
                    <h2 class="sla-title" id="slaTitle"><button class="dashboard-drag-handle" data-drag-handle="true" type="button" aria-label="Reorganizar: Monitoramento" title="Arraste para reorganizar"><i class="fas fa-grip-vertical" aria-hidden="true"></i></button><i class="fas fa-gauge-high" aria-hidden="true"></i> Monitoramento
                        <span class="info-tip" tabindex="0" data-tip="Distribuição de urgência: percentual de cada nível (Crítico + Alta, Médio, Baixo) sobre os chamados classificados no período.">i</span>
                    </h2>
                    <p class="sla-subtitle">Status de urgência dos chamados</p>
                </div>
                <div class="sla-period">
                    <select id="slaPeriodSelect" aria-label="Período do monitoramento de SLA">${options}</select>
                    <i class="fas fa-chevron-down" aria-hidden="true"></i>
                </div>
            </div>
            <div class="sla-body" id="slaBody" aria-live="polite">
                <div class="sla-gauges" id="slaGauges">${SLA_LEVELS.map(slaGaugeMarkup).join('')}</div>
                <div class="sla-message" id="slaMessage" hidden></div>
                <div class="sla-skeleton" id="slaSkeleton" aria-hidden="true">
                    <div class="skeleton-block"></div><div class="skeleton-block"></div><div class="skeleton-block"></div>
                </div>
            </div>
            <p class="sla-note" id="slaNote"></p>`;
        host.classList.add('sla-card');
        host.classList.remove('stats-grid');
        host.setAttribute('role', 'region');
        host.setAttribute('aria-labelledby', 'slaTitle');

        const select = document.getElementById('slaPeriodSelect');
        select.value = slaPeriod;
        select.addEventListener('change', () => {
            slaPeriod = select.value;
            try { if (typeof saveUIPrefs === 'function') saveUIPrefs(); } catch (e) { /* prefs são opcionais */ }
            if (typeof getFilteredData === 'function') renderSlaMonitor(getFilteredData());
        });
        void host.offsetWidth; // força layout: o primeiro preenchimento dos arcos anima a partir de zero
        slaBuilt = true;
        return true;
    }

    function slaTweenNumber(el, target) {
        const from = Number(el.dataset.value) || 0;
        el.dataset.value = String(target);
        const text = v => (v === 0 ? '0%' : (v < 1 ? '<1%' : Math.round(v) + '%'));
        const prev = slaCountTweens.get(el);
        if (prev) cancelAnimationFrame(prev);
        if (slaReducedMotion() || from === target) { el.textContent = text(target); return; }
        const t0 = performance.now();
        const step = now => {
            const k = Math.min(1, (now - t0) / SLA_COUNT_MS);
            const eased = 1 - Math.pow(1 - k, 3);
            const v = from + (target - from) * eased;
            // durante o tween, evita mostrar "<1%" piscando: usa o inteiro mais próximo
            el.textContent = k >= 1 ? text(target) : Math.round(v) + '%';
            if (k < 1) slaCountTweens.set(el, requestAnimationFrame(step));
        };
        slaCountTweens.set(el, requestAnimationFrame(step));
    }

    function slaSetGauge(level, data, isEmpty) {
        const gauge = document.querySelector(`#slaGauges .sla-gauge[data-level="${level.key}"]`);
        if (!gauge) return;
        const arc = gauge.querySelector('.sla-ring-arc');
        const pct = isEmpty ? 0 : data.pct;
        // comprimento visível: proporcional ao percentual, descontando a pequena separação no círculo
        const len = pct > 0 ? Math.max(0.8, (pct / 100) * (100 - SLA_RING_GAP)) : 0;
        arc.setAttribute('stroke-dasharray', `${len} 100`);
        arc.classList.toggle('is-zero', len === 0);
        slaTweenNumber(gauge.querySelector('.sla-percent'), pct);

        const n = data.count;
        gauge.querySelector('.sla-foot-text').textContent = `${n.toLocaleString('pt-BR')} ${n === 1 ? level.singular : level.plural}`;
        gauge.querySelector('.sla-foot-sub').textContent = isEmpty ? '' : `${data.open.toLocaleString('pt-BR')} em aberto`;
        const pctLabel = isEmpty ? 'sem dados' : fmtPct(pct) + ' dos chamados classificados';
        gauge.querySelector('.sla-ring-wrap').setAttribute('aria-label', `${level.label}: ${pctLabel}, ${n} ${n === 1 ? level.singular : level.plural}`);
    }

    function slaShowMessage(text, kind) {
        const msg = document.getElementById('slaMessage');
        const gauges = document.getElementById('slaGauges');
        if (!msg || !gauges) return;
        if (!text) { msg.hidden = true; gauges.classList.remove('is-muted'); return; }
        const icon = kind === 'error' ? 'fa-triangle-exclamation' : 'fa-inbox';
        msg.className = 'sla-message' + (kind === 'error' ? ' is-error' : '');
        msg.innerHTML = `<i class="fas ${icon}" aria-hidden="true"></i><span>${slaEscape(text)}</span>`;
        msg.hidden = false;
        gauges.classList.add('is-muted');
    }

    function slaFmtDate(d) { return d ? d.toLocaleDateString('pt-BR') : ''; }

    function renderSlaMonitor(filteredIssues) {
        if (!slaBuilt && !slaBuild()) return;
        const note = document.getElementById('slaNote');
        try {
            const select = document.getElementById('slaPeriodSelect');
            if (select && select.value !== slaPeriod) select.value = slaPeriod;

            if (!allIssues || !allIssues.length) {
                SLA_LEVELS.forEach(l => slaSetGauge(l, { count: 0, open: 0, pct: 0 }, true));
                slaShowMessage('Nenhum dado carregado. Selecione um mês para ver a distribuição de urgência.');
                note.textContent = '';
                return;
            }

            const s = slaComputeSummary(filteredIssues || [], slaPeriod);
            const isEmpty = s.classified === 0;
            SLA_LEVELS.forEach(l => slaSetGauge(l, s.levels[l.key], isEmpty));

            if (isEmpty) {
                slaShowMessage(s.total > 0
                    ? 'Os chamados deste período não possuem prioridade reconhecida (Crítica/Gravíssima/Alta, Média ou Baixa/Trivial).'
                    : 'Nenhum chamado para os filtros e o período selecionados.');
            } else {
                slaShowMessage('');
            }

            const parts = [];
            if (!isEmpty) parts.push(`${s.classified.toLocaleString('pt-BR')} ${pluralChamados(s.classified)} classificados`);
            if (slaPeriod !== 'all' && s.anchor) {
                parts.push(slaPeriod === '1d' ? `em ${slaFmtDate(s.anchor)}` : `de ${slaFmtDate(s.from)} a ${slaFmtDate(s.anchor)}`);
            }
            if (s.unclassified > 0) parts.push(`${s.unclassified.toLocaleString('pt-BR')} sem prioridade reconhecida (fora do cálculo)`);
            const scope = parts.length ? parts.join(' · ') + '. ' : '';
            note.textContent = scope + '';
        } catch (err) {
            console.error('[SlaMonitor] falha ao calcular indicadores:', err);
            SLA_LEVELS.forEach(l => slaSetGauge(l, { count: 0, open: 0, pct: 0 }, true));
            slaShowMessage('Não foi possível calcular os indicadores de urgência.', 'error');
            if (note) note.textContent = '';
        }
    }

    // Estado de carregamento — acompanhado do overlay global (showLoadingOverlay/hideLoadingOverlay).
    function setSlaLoading(isLoading) {
        const host = document.getElementById('statsGrid');
        if (!host) return;
        host.classList.toggle('is-loading', !!isLoading);
        host.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    }

    function restoreSlaPeriodPref() {
        try {
            const prefs = (typeof getPrefs === 'function') ? getPrefs() : {};
            if (prefs && SLA_PERIODS.some(p => p.value === prefs.slaPeriod)) slaPeriod = prefs.slaPeriod;
        } catch (e) { /* ignora */ }
    }
    function getSlaPeriod() { return slaPeriod; }
