// =====================================================================
    // Tema visual dos gráficos — paleta quente (mesma do restante do dashboard)
    // =====================================================================
    Chart.defaults.font.family = "'Inter', 'Segoe UI', Roboto, sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = '#7d7367';
    Chart.defaults.animation.duration = 650;
    Chart.defaults.animation.easing = 'easeOutQuart';
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.plugins.legend.labels.pointStyle = 'circle';
    Chart.defaults.plugins.legend.labels.boxWidth = 8;
    Chart.defaults.plugins.legend.labels.boxHeight = 8;
    Chart.defaults.plugins.legend.labels.padding = 14;
    Chart.defaults.plugins.tooltip.backgroundColor = '#1c1712';
    Chart.defaults.plugins.tooltip.padding = { top: 10, bottom: 10, left: 12, right: 12 };
    Chart.defaults.plugins.tooltip.cornerRadius = 12;
    Chart.defaults.plugins.tooltip.boxPadding = 6;
    Chart.defaults.plugins.tooltip.usePointStyle = true;
    Chart.defaults.plugins.tooltip.titleFont = { weight: '700', size: 13 };
    Chart.defaults.plugins.tooltip.bodyFont = { weight: '500', size: 12 };
    Chart.defaults.plugins.tooltip.caretSize = 6;
    Chart.defaults.scale.grid.color = 'rgba(28, 23, 18, 0.07)';
    Chart.defaults.scale.grid.drawTicks = false;
    Chart.defaults.scale.border.display = false;
    Chart.defaults.scale.ticks.padding = 8;

    // ----- helpers de cor / formatação ---------------------------------------------------------
    function chartIsDark() { return document.body.classList.contains('theme-dark'); }
    function chartInk()    { return chartIsDark() ? '#f5f4f2' : '#1c1712'; }
    function chartMuted()  { return chartIsDark() ? '#9a968f' : '#7d7367'; }
    function chartSurface() {
        const v = getComputedStyle(document.body).getPropertyValue('--surface').trim();
        return v || (chartIsDark() ? '#161616' : '#fdfaf5');
    }

    function withAlpha(color, a) {
        if (typeof color !== 'string') return color;
        if (color.charAt(0) === '#') {
            let h = color.slice(1);
            if (h.length === 3) h = h.split('').map(c => c + c).join('');
            const n = parseInt(h.slice(0, 6), 16);
            return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
        }
        if (color.indexOf('hsl(') === 0) return color.replace('hsl(', 'hsla(').replace(')', `, ${a})`);
        return color;
    }

    // Escolhe texto claro ou escuro conforme a cor do fundo (para o % dentro das fatias)
    function readableOn(color) {
        let lum = 0.4;
        if (typeof color === 'string' && color.charAt(0) === '#') {
            let h = color.slice(1);
            if (h.length === 3) h = h.split('').map(c => c + c).join('');
            const n = parseInt(h.slice(0, 6), 16);
            lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
        } else if (typeof color === 'string') {
            const m = color.match(/hsla?\(\s*[\d.]+\s*,\s*[\d.]+%\s*,\s*([\d.]+)%/);
            if (m) lum = parseFloat(m[1]) / 100;
        }
        return lum > 0.62 ? '#1c1712' : '#ffffff';
    }

    function fmtPct(value) {
        if (!value) return '0%';
        if (value < 1) return '<1%';
        const r = Math.round(value * 10) / 10;
        return (Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',')) + '%';
    }
    function pluralChamados(n) { return n === 1 ? 'chamado' : 'chamados'; }

    function visibleTotal(chart) {
        const data = chart.data.datasets[0].data;
        return data.reduce((acc, v, i) => (chart.getDataVisibility(i) ? acc + (Number(v) || 0) : acc), 0);
    }

    // ----- gradientes (funções "scriptable": só desenham quando a área do gráfico já existe) ---
    function barGradient(color, horizontal) {
        return function (ctx) {
            const chart = ctx.chart, area = chart.chartArea;
            if (!area) return color;
            const g = horizontal
                ? chart.ctx.createLinearGradient(area.left, 0, area.right, 0)
                : chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
            g.addColorStop(0, withAlpha(color, 0.5));
            g.addColorStop(1, color);
            return g;
        };
    }
    function areaGradient(color, topAlpha) {
        return function (ctx) {
            const chart = ctx.chart, area = chart.chartArea;
            if (!area) return withAlpha(color, 0.1);
            const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
            g.addColorStop(0, withAlpha(color, topAlpha));
            g.addColorStop(1, withAlpha(color, 0));
            return g;
        };
    }

    function pathRoundRect(ctx, x, y, w, h, r) {
        if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
        ctx.rect(x, y, w, h);
    }

    // ----- plugins locais ----------------------------------------------------------------------

    // Valor numérico na ponta de cada barra
    const barValueLabelsPlugin = {
        id: 'barValueLabels',
        afterDatasetsDraw(chart) {
            const meta = chart.getDatasetMeta(0);
            if (!meta || meta.hidden) return;
            const horizontal = chart.options.indexAxis === 'y';
            const ctx = chart.ctx;
            ctx.save();
            ctx.font = `700 12px ${Chart.defaults.font.family}`;
            meta.data.forEach((bar, i) => {
                const v = chart.data.datasets[0].data[i];
                if (v === null || v === undefined) return;
                if (horizontal) {
                    const label = String(v);
                    const labelWidth = ctx.measureText(label).width;
                    const fitsOutside = bar.x + 8 + labelWidth <= chart.chartArea.right - 12;
                    ctx.textAlign = fitsOutside ? 'left' : 'right';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle = fitsOutside ? chartInk() : '#ffffff';
                    ctx.fillText(label, fitsOutside ? bar.x + 8 : bar.x - 8, bar.y);
                } else {
                    ctx.fillStyle = chartInk();
                    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
                    ctx.fillText(String(v), bar.x, bar.y - 6);
                }
            });
            ctx.restore();
        }
    };

    // Trilho claro atrás das barras horizontais
    const barTrackPlugin = {
        id: 'barTrack',
        beforeDatasetsDraw(chart) {
            const meta = chart.getDatasetMeta(0);
            const area = chart.chartArea;
            if (!area || !meta || !meta.data.length) return;
            const ctx = chart.ctx;
            ctx.save();
            ctx.fillStyle = chartIsDark() ? 'rgba(255,255,255,0.05)' : 'rgba(28,23,18,0.05)';
            meta.data.forEach(bar => {
                const h = bar.height || 20;
                ctx.beginPath();
                pathRoundRect(ctx, area.left, bar.y - h / 2, area.right - area.left, h, 8);
                ctx.fill();
            });
            ctx.restore();
        }
    };

    // Linha vertical tracejada seguindo o mouse nos gráficos de linha/área
    const crosshairPlugin = {
        id: 'crosshair',
        afterDatasetsDraw(chart) {
            const active = chart.getActiveElements();
            const area = chart.chartArea;
            if (!active.length || !area) return;
            const x = active[0].element.x;
            const ctx = chart.ctx;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(x, area.top);
            ctx.lineTo(x, area.bottom);
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = chartIsDark() ? 'rgba(255,255,255,0.22)' : 'rgba(28,23,18,0.22)';
            ctx.stroke();
            ctx.restore();
        }
    };

    // % dentro das fatias grandes (fatias pequenas ficam só na legenda e no hover)
    const sliceLabelsPlugin = {
        id: 'sliceLabels',
        afterDatasetsDraw(chart, args, opts) {
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data.length) return;
            const total = visibleTotal(chart);
            if (total <= 0) return;
            const data = chart.data.datasets[0].data;
            const colors = chart.data.datasets[0].backgroundColor;
            const minimumCount = opts && Number.isFinite(opts.minimumCount) ? opts.minimumCount : 1;
            const volumeThresholds = opts && Array.isArray(opts.volumeThresholds) ? opts.volumeThresholds : [];
            const thresholdMinimum = volumeThresholds.reduce((minimum, threshold) =>
                total > threshold.total ? Math.max(minimum, threshold.minimumCount) : minimum, minimumCount);
            // Piso em % (independe do volume): com muitos meses selecionados, fatias pequenas ficavam
            // com o rótulo espremido/sobreposto. Compara o valor já arredondado, igual ao exibido (1 casa).
            const minimumPercent = opts && Number.isFinite(opts.minimumPercent) ? opts.minimumPercent : 0;
            const ctx = chart.ctx;
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 11px ${Chart.defaults.font.family}`;
            meta.data.forEach((arc, i) => {
                if (!chart.getDataVisibility(i)) return;
                const value = Number(data[i]) || 0;
                const share = value / total;
                if (value < thresholdMinimum || share <= 0) return;
                if (Math.round(share * 1000) / 10 < minimumPercent) return;
                const angle = (arc.startAngle + arc.endAngle) / 2;
                const radius = (arc.innerRadius + arc.outerRadius) / 2;
                const fontSize = share < 0.06 ? 8 : 11;
                ctx.fillStyle = readableOn(Array.isArray(colors) ? colors[i] : colors);
                ctx.font = `700 ${fontSize}px ${Chart.defaults.font.family}`;
                const offset = Number(arc.options.offset) || 0;
                const hoverOffset = Number(chart.data.datasets[0].hoverOffset) || 8;
                const hoverProgress = Math.min(1, offset / hoverOffset);
                const x = arc.x + Math.cos(angle) * (radius + offset);
                const y = arc.y + Math.sin(angle) * (radius + offset);
                ctx.save();
                ctx.translate(x, y);
                ctx.scale(1 + hoverProgress * 0.12, 1 + hoverProgress * 0.12);
                ctx.fillText(fmtPct(share * 100), 0, 0);
                ctx.restore();
            });
            ctx.restore();
        }
    };

    // Texto no centro da rosca: total por padrão; setor + quantidade + % ao passar o mouse
    const doughnutCenterPlugin = {
        id: 'doughnutCenter',
        afterDraw(chart, args, opts) {
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data.length) return;
            const arc = meta.data[0];
            const inner = arc.innerRadius;
            if (!inner || inner < 36) return;
            const ctx = chart.ctx;
            const data = chart.data.datasets[0].data;
            const total = visibleTotal(chart);
            const maxW = inner * 1.6;
            const display = "Manrope, 'Inter', sans-serif";
            const body = Chart.defaults.font.family;
            const active = chart.getActiveElements();
            if (active.length && opts && opts.hideOnHover) return;

            function fit(text) {
                if (ctx.measureText(text).width <= maxW) return text;
                let t = text;
                while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
                return t + '…';
            }

            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (active.length && chart.getDataVisibility(active[0].index)) {
                const i = active[0].index;
                const v = Number(data[i]) || 0;
                const pct = total > 0 ? (v / total) * 100 : 0;
                ctx.font = `600 12px ${body}`;
                ctx.fillStyle = chartMuted();
                ctx.fillText(fit(String(chart.data.labels[i])), arc.x, arc.y - 27);
                ctx.font = `800 30px ${display}`;
                ctx.fillStyle = chartInk();
                ctx.fillText(String(v), arc.x, arc.y);
                ctx.font = `600 12px ${body}`;
                ctx.fillStyle = chartMuted();
                ctx.fillText(`${pluralChamados(v)} (${fmtPct(pct)})`, arc.x, arc.y + 25);
            } else {
                ctx.font = `800 30px ${display}`;
                ctx.fillStyle = chartInk();
                ctx.fillText(String(total), arc.x, arc.y - 6);
                ctx.font = `600 12px ${body}`;
                ctx.fillStyle = chartMuted();
                ctx.fillText((opts && opts.label) || 'chamados', arc.x, arc.y + 19);
            }
            ctx.restore();
        }
    };

    Chart.Tooltip.positioners.doughnutCenter = function (items) {
        if (!items.length) return false;
        const { datasetIndex, index } = items[0];
        const arc = this.chart.getDatasetMeta(datasetIndex).data[index];
        return { x: arc.x, y: arc.y };
    };

    // Tooltip padrão das roscas: quantidade + % do total
    function doughnutTooltipCallbacks() {
        return {
            title: function (items) { return items.length ? items[0].label : ''; },
            label: function (ctx) {
                const value = Number(ctx.raw) || 0;
                const total = visibleTotal(ctx.chart);
                const pct = total > 0 ? (value / total) * 100 : 0;
                if (value === 0) return ['0 chamados', 'Setor desativado'];
                return [`${value} ${pluralChamados(value)}`, `${fmtPct(pct)} do total`];
            }
        };
    }

    function relatorDisplayName(value) {
        const name = String(value === undefined || value === null || value === '' ? 'Não informado' : value);
        return name.replace(/@serttel\.com\.br$/i, '').trim().split(/\s+/).slice(0, 2).join(' ');
    }

    function calcularTempoMedioResolucao(issues) {
        let diffs = [];
        issues.forEach(i => {
            if (!config.resolvedTypes.has(i.resolucao) || !i.criado || !i.atualizado) return;
            let dCriado = new Date(i.criado + 'T00:00:00');
            let dAtualizado = new Date(i.atualizado + 'T00:00:00');
            let diffMs = dAtualizado - dCriado;
            if (isNaN(diffMs) || diffMs < 0) return;
            diffs.push(diffMs);
        });
        if (!diffs.length) return { label: '—', avgHours: 0 };
        let avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
        let avgHours = avgMs / (1000 * 60 * 60);
        let dias = Math.floor(avgHours / 24);
        let horas = Math.round(avgHours % 24);
        let label;
        if (dias === 0) label = `${horas}h`;
        else if (horas === 0) label = `${dias}d`;
        else label = `${dias}d ${horas}h`;
        return { label, avgHours };
    }

    const MESES_ORDEM = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

    function getMesAnterior(mesNome, ano) {
        const idx = MESES_ORDEM.indexOf(mesNome);
        if (idx === -1) return null;
        const totalIdx = idx + parseInt(ano, 10) * 12 - 1;
        const novoAno = Math.floor(totalIdx / 12);
        const novoIdx = ((totalIdx % 12) + 12) % 12;
        return { mes: MESES_ORDEM[novoIdx], ano: String(novoAno) };
    }

    function buildTrendBadge(current, previous, lowerIsBetter) {
        if (previous === null || previous === undefined || (previous === 0 && current === 0)) return '';
        const diff = current - previous;
        const pct = previous !== 0 ? Math.round((diff / previous) * 100) : 100;
        if (pct === 0) return `<span class="stat-trend stat-trend-flat"><i class="fas fa-equals"></i> Igual ao mês anterior</span>`;
        const isUp = pct > 0;
        const isGood = lowerIsBetter ? !isUp : isUp;
        const cls = isGood ? 'stat-trend-down' : 'stat-trend-up';
        const icon = isUp ? 'fa-arrow-up' : 'fa-arrow-down';
        return `<span class="stat-trend ${cls}"><i class="fas ${icon}"></i> ${Math.abs(pct)}% vs. mês anterior</span>`;
    }

    function calcularAging(issues, thresholdDays) {
        const now = new Date();
        let count = 0;
        issues.forEach(i => {
            if (i.resolucao || !i.criado) return;
            const dCriado = new Date(i.criado + 'T00:00:00');
            if (isNaN(dCriado.getTime())) return;
            const diffDays = Math.floor((now - dCriado) / (1000 * 60 * 60 * 24));
            if (diffDays > thresholdDays) count++;
        });
        return count;
    }

    function updateDashboard() {
        let filtered = getFilteredData();
        // Monitoramento de SLA (substitui o antigo stats-grid) — ver SlaMonitor.js
        renderSlaMonitor(filtered);

        if (typeof renderSmartInsights === 'function') renderSmartInsights(filtered);

        let setorMap = new Map();
        filtered.forEach(i=>{ let s = i.setor && i.setor.trim()!=='' ? i.setor : 'Não informado'; if(activeSectors.get(s)) setorMap.set(s,(setorMap.get(s)||0)+1); });
        let setorEntries = Array.from(setorMap.entries()).sort((a,b)=>b[1]-a[1]);
        let setorLabels = setorEntries.map(e=>e[0]);
        let setorData = setorEntries.map(e=>e[1]);
        let inactiveColor = '#d8dfda';
        let bgColors = setorLabels.map(label => activeSectors.get(label) === true ? (setorColorMap.get(label) || corDaPaletaSetor(0)) : inactiveColor);
        if(setorChart) setorChart.destroy();
        setorChart = new Chart(document.getElementById('setorChart'), {
            type: 'doughnut',
            data: {
                labels: setorLabels,
                datasets: [{
                    data: setorData,
                    backgroundColor: bgColors,
                    borderWidth: 0,
                    spacing: 3,
                    borderRadius: 7,
                    hoverOffset: 8
                }]
            },
            plugins: [sliceLabelsPlugin, doughnutCenterPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: true,
                cutout: '64%',
                layout: { padding: 10 },
                onHover: function(evt, elements, chart) {
                    chart.canvas.style.cursor = elements.length ? 'pointer' : 'default';
                },
                onClick: function(evt, elements, chart) {
                    if (!elements.length) return;
                    const label = chart.data.labels[elements[0].index];
                    const setorSelect = document.getElementById('filterSetor');
                    if (!setorSelect) return;
                    const jaSelecionado = setorSelect.value === label;
                    setorSelect.value = jaSelecionado ? 'all' : label;
                    updateDashboard();
                    saveUIPrefs();
                },
                plugins: {
                    sliceLabels: {
                        minimumPercent: 2.0,
                        minimumCount: 3,
                        volumeThresholds: [
                            { total: 240, minimumCount: 5 },
                            { total: 340, minimumCount: 10 }
                        ]
                    },
                    doughnutCenter: { label: 'chamados', hideOnHover: true },
                    legend: {
                        position: 'right',
                        labels: {
                            boxWidth: 10,
                            boxHeight: 10,
                            padding: 12,
                            color: chartInk(),
                            generateLabels: function(chart) {
                                const items = Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart);
                                const total = visibleTotal(chart);
                                return items.map(item => {
                                    const value = Number(chart.data.datasets[0].data[item.index]) || 0;
                                    const pct = total > 0 ? (value / total) * 100 : 0;
                                    item.text = `${item.text} (${fmtPct(pct)})`;
                                    item.lineWidth = 0;
                                    return item;
                                });
                            },
                            onClick: function(e, legendItem, legend) {
                                const index = legendItem.index;
                                const chart = legend.chart;
                                const label = chart.data.labels[index];
                                const currentState = activeSectors.get(label);
                                activeSectors.set(label, !currentState);

                                const newColors = chart.data.datasets[0].backgroundColor.map((color, idx) => {
                                    const sectorLabel = chart.data.labels[idx];
                                    return activeSectors.get(sectorLabel) === true ? (setorColorMap.get(sectorLabel) || corDaPaletaSetor(0)) : inactiveColor;
                                });
                                chart.data.datasets[0].backgroundColor = newColors;

                                const updatedData = chart.data.datasets[0].data.map((value, idx) => {
                                    const sectorLabel = chart.data.labels[idx];
                                    return activeSectors.get(sectorLabel) === true ? value : 0;
                                });
                                chart.data.datasets[0].data = updatedData;
                                chart.update();

                                saveCurrentMonthState();
                                updateDashboard();
                            }
                        }
                    },
                    tooltip: {
                        position: 'doughnutCenter',
                        xAlign: 'center',
                        yAlign: 'center',
                        callbacks: doughnutTooltipCallbacks()
                    }
                }
            }
        });

        let relMap = new Map(); filtered.forEach(i=>relMap.set(i.relator,(relMap.get(i.relator)||0)+1));
        let topRel = Array.from(relMap.entries()).sort((a,b)=>b[1]-a[1]).slice(0,5);
        if(relatorChart) relatorChart.destroy();
        relatorChart = new Chart(document.getElementById('relatorChart'), {
            type: 'bar',
            data: {
                labels: topRel.map(r => relatorDisplayName(r[0])),
                datasets: [{
                    label: 'Chamados',
                    data: topRel.map(r => r[1]),
                    backgroundColor: barGradient('#3f7fb6', true),
                    borderRadius: 8,
                    borderSkipped: false,
                    maxBarThickness: 22
                }]
            },
            plugins: [barTrackPlugin, barValueLabelsPlugin],
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: true,
                layout: { padding: { right: 6 } },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            title: function(items) { return items.length ? relatorDisplayName(items[0].label) : ''; },
                            label: function(ctx) { return `${ctx.raw} ${pluralChamados(ctx.raw)}`; }
                        }
                    }
                },
                scales: {
                    x: {
                        display: false,
                        beginAtZero: true,
                        max: Math.max(1, ...topRel.map(r => Number(r[1]) || 0))
                    },
                    y: {
                        grid: { display: false },
                        ticks: {
                            color: chartInk(),
                            font: { weight: '600' },
                            callback: function(value) {
                                const l = String(this.getLabelForValue(value));
                                return l.length > 24 ? l.substring(0, 22) + '…' : l;
                            }
                        }
                    }
                }
            }
        });

        let resolMap = new Map(); filtered.forEach(i=>resolMap.set(i.resolucao,(resolMap.get(i.resolucao)||0)+1));
        if(resolChart) resolChart.destroy();
        resolChart = new Chart(document.getElementById('resolucaoChart'), {
            type: 'bar',
            data: {
                labels: Array.from(resolMap.keys()),
                datasets: [{
                    label: 'Quantidade',
                    data: Array.from(resolMap.values()),
                    backgroundColor: barGradient('#2fa066', false),
                    borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0 },
                    borderSkipped: false,
                    maxBarThickness: 38
                }]
            },
            plugins: [barValueLabelsPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function(ctx) { return `${ctx.raw} ${pluralChamados(ctx.raw)}`; }
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false } },
                    y: { beginAtZero: true, grace: '14%', ticks: { precision: 0 } }
                }
            }
        });

        let priMap = new Map(); filtered.forEach(i=>priMap.set(i.prioridade,(priMap.get(i.prioridade)||0)+1));
        let priLabels = priorityOrder.filter(p=>priMap.has(p)).concat(Array.from(priMap.keys()).filter(p=>!priorityOrder.includes(p)));
        if(prioridadeChart) prioridadeChart.destroy();
        prioridadeChart = new Chart(document.getElementById('prioridadeChart'), {
            type: 'doughnut',
            data: {
                labels: priLabels,
                datasets: [{
                    data: priLabels.map(p => priMap.get(p)),
                    backgroundColor: priLabels.map(p => priorityColors[p] || '#93a89f'),
                    borderWidth: 0,
                    spacing: 3,
                    borderRadius: 6,
                    hoverOffset: 6
                }]
            },
            plugins: [sliceLabelsPlugin, doughnutCenterPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: true,
                cutout: '68%',
                layout: { padding: 8 },
                plugins: {
                    sliceLabels: { minimumCount: 30 },
                    doughnutCenter: { label: 'chamados' },
                    legend: {
                        position: 'right',
                        labels: {
                            boxWidth: 10,
                            boxHeight: 10,
                            padding: 10,
                            color: chartInk(),
                            generateLabels: function(chart) {
                                const items = Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart);
                                return items.map(item => {
                                    const value = Number(chart.data.datasets[0].data[item.index]) || 0;
                                    item.text = `${item.text} (${value})`;
                                    item.lineWidth = 0;
                                    return item;
                                });
                            }
                        }
                    },
                    tooltip: { callbacks: doughnutTooltipCallbacks() }
                }
            }
        });

        let timeMap = new Map(); filtered.forEach(i=>{ if(i.atualizado) timeMap.set(i.atualizado,(timeMap.get(i.atualizado)||0)+1); });
        let createdMap = new Map(); filtered.forEach(i=>{ if(i.criado) createdMap.set(i.criado,(createdMap.get(i.criado)||0)+1); });
        let allDatesSet = new Set([...timeMap.keys(), ...createdMap.keys()]);
        let sortedDates = Array.from(allDatesSet).sort();
        if(timelineChart) timelineChart.destroy();

        const timelineValues = sortedDates.flatMap(d => [createdMap.get(d) || 0, timeMap.get(d) || 0]);
        const hasVisibleData = timelineValues.some(v => v > 0);

        if (!sortedDates.length || !hasVisibleData) {
            const ctx = document.getElementById('timelineChart');
            if (ctx) {
                const parent = ctx.parentElement;
                ctx.style.display = 'none';
                if (parent && !parent.querySelector('.chart-empty-state')) {
                    const empty = document.createElement('div');
                    empty.className = 'chart-empty-state';
                    empty.innerHTML = '<i class="fas fa-calendar-alt"></i> Não há dados para renderizar a linha do tempo com os filtros atuais.';
                    parent.appendChild(empty);
                }
            }
            return;
        }

        const timelineMaxValue = Math.max(1, ...timelineValues) + 1;
        const timelineChartCanvas = document.getElementById('timelineChart');
        if (timelineChartCanvas) timelineChartCanvas.style.display = 'block';
        const emptyState = document.querySelector('#timelineSection .chart-empty-state');
        if (emptyState) emptyState.remove();

        const timelinePointRadius = sortedDates.length <= 12 ? 3 : 0;
        const timelineDataset = (label, color, valueMap) => ({
            label,
            data: sortedDates.map(d => valueMap.get(d) || 0),
            borderColor: color,
            backgroundColor: areaGradient(color, 0.28),
            fill: true,
            tension: 0.4,
            cubicInterpolationMode: 'monotone',
            borderWidth: 2.5,
            spanGaps: true,
            pointRadius: timelinePointRadius,
            pointBackgroundColor: color,
            pointBorderColor: chartSurface(),
            pointBorderWidth: 2,
            pointHoverRadius: 6,
            pointHoverBackgroundColor: color,
            pointHoverBorderColor: chartSurface(),
            pointHoverBorderWidth: 3,
            pointHitRadius: 14
        });

        timelineChart = new Chart(timelineChartCanvas, {
            type: 'line',
            data: {
                labels: sortedDates.map(d => d.split('-').reverse().join('/')),
                datasets: [
                    timelineDataset('Criados', '#3f7fb6', createdMap),
                    timelineDataset('Resolvidos', '#2fa066', timeMap)
                ]
            },
            plugins: [crosshairPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'bottom', labels: { color: chartInk() } },
                    tooltip: {
                        callbacks: {
                            label: function(ctx) { return ` ${ctx.dataset.label}: ${ctx.raw}`; }
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
                    y: {
                        beginAtZero: true,
                        min: 0,
                        max: timelineMaxValue,
                        ticks: { precision: 0 }
                    }
                }
            }
        });

        renderSetorTimelineChart(filtered);
        renderHeatmap(filtered);

        let tbody = document.getElementById('tableBody');
        currentRows = sortRows(filtered);
        currentPage = 1;
        updateSortIcons();
        renderTablePage();
    }

    function renderSetorTimelineChart(filtered) {
        const canvas = document.getElementById('setorTimelineChart');
        const wrap = document.getElementById('setorTimelineWrap');
        const emptyState = document.getElementById('setorTimelineEmptyState');
        if (!canvas) return;

        const monthSetorMap = new Map();
        const totalsPorSetor = new Map();
        filtered.forEach(i => {
            if (!i.criado) return;
            const mesKey = i.criado.substring(0, 7); // "YYYY-MM"
            const setor = i.setor && i.setor.trim() !== '' ? i.setor : 'Não informado';
            if (!activeSectors.get(setor)) return;
            if (!monthSetorMap.has(mesKey)) monthSetorMap.set(mesKey, new Map());
            const setorMap = monthSetorMap.get(mesKey);
            setorMap.set(setor, (setorMap.get(setor) || 0) + 1);
            totalsPorSetor.set(setor, (totalsPorSetor.get(setor) || 0) + 1);
        });

        const meses = Array.from(monthSetorMap.keys()).sort();

        if (meses.length < 2) {
            if (setorTimelineChart) { setorTimelineChart.destroy(); setorTimelineChart = null; }
            const tip = document.getElementById('setorTimelineTooltip');
            if (tip) tip.classList.remove('active');
            if (wrap) wrap.style.display = 'none';
            if (emptyState) emptyState.style.display = 'flex';
            return;
        }
        if (wrap) wrap.style.display = 'block';
        if (emptyState) emptyState.style.display = 'none';

        const mesLabels = meses.map(m => {
            const [ano, mes] = m.split('-');
            const nomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
            return `${nomes[parseInt(mes,10)-1]}/${ano.slice(2)}`;
        });

        const setoresOrdenados = Array.from(totalsPorSetor.entries()).sort((a,b) => b[1]-a[1]).map(e => e[0]);

        const datasets = setoresOrdenados.map((setor) => {
            const cor = setorColorMap.get(setor) || corDaPaletaSetor(0);
            return {
                label: setor,
                data: meses.map(m => monthSetorMap.get(m).get(setor) || 0),
                backgroundColor: withAlpha(cor, 0.78),
                borderColor: cor,
                borderWidth: 1.5,
                fill: true,
                tension: 0.4,
                pointRadius: 0,
                pointHoverRadius: 4,
                pointHitRadius: 12
            };
        });

        if (setorTimelineChart) setorTimelineChart.destroy();

        setorTimelineChart = new Chart(canvas, {
            type: 'line',
            data: { labels: mesLabels, datasets },
            plugins: [crosshairPlugin],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'bottom', labels: { color: chartInk() } },
                    tooltip: { enabled: false, external: setorTimelineExternalTooltip }
                },
                scales: {
                    y: { beginAtZero: true, stacked: true, ticks: { precision: 0 } },
                    x: { stacked: true, grid: { display: false } }
                }
            }
        });
    }

    function setorTimelineExternalTooltip(context) {
        const el = document.getElementById('setorTimelineTooltip');
        if (!el) return;
        const tooltipModel = context.tooltip;

        if (!tooltipModel || tooltipModel.opacity === 0) {
            el.classList.remove('active');
            return;
        }

        const titleLines = tooltipModel.title || [];
        const items = (tooltipModel.dataPoints || [])
            .filter(dp => typeof dp.raw === 'number' && dp.raw > 0)
            .sort((a, b) => b.raw - a.raw);
        const total = items.reduce((sum, dp) => sum + dp.raw, 0);
        const MAX_ITEMS = 20;
        const visibleItems = items.slice(0, MAX_ITEMS);
        const restCount = items.length - visibleItems.length;
        const restTotal = items.slice(MAX_ITEMS).reduce((sum, dp) => sum + dp.raw, 0);

        let html = '';
        if (titleLines.length) html += `<div class="ctt-title">${titleLines.join(' ')}</div>`;
        if (!items.length) {
            html += `<div class="ctt-row"><span class="ctt-label">Nenhum chamado neste mês</span></div>`;
        } else {
            html += '<div class="ctt-body">';
            visibleItems.forEach(dp => {
                const color = dp.dataset.borderColor || dp.dataset.backgroundColor;
                html += `<div class="ctt-row">
                    <span class="ctt-dot" style="background:${color};"></span>
                    <span class="ctt-label">${dp.dataset.label}</span>
                    <span class="ctt-value">${dp.raw}</span>
                </div>`;
            });
            if (restCount > 0) {
                html += `<div class="ctt-row ctt-more">
                    <span class="ctt-label">+${restCount} outro${restCount > 1 ? 's' : ''} setor${restCount > 1 ? 'es' : ''}</span>
                    <span class="ctt-value">${restTotal}</span>
                </div>`;
            }
            html += '</div>';
            html += `<div class="ctt-total"><span>Total</span><span>${total}</span></div>`;
        }
        el.innerHTML = html;

        const canvasRect = context.chart.canvas.getBoundingClientRect();
        el.classList.add('active');

        const elRect = el.getBoundingClientRect();
        let left = canvasRect.left + tooltipModel.caretX + 14;
        let top = canvasRect.top + tooltipModel.caretY - elRect.height / 2;

        if (left + elRect.width > window.innerWidth - 8) left = canvasRect.left + tooltipModel.caretX - elRect.width - 14;
        if (left < 8) left = 8;
        if (top + elRect.height > window.innerHeight - 8) top = window.innerHeight - elRect.height - 8;
        if (top < 8) top = 8;

        el.style.left = left + 'px';
        el.style.top = top + 'px';
    }

    function renderHeatmap(filtered) {
        const container = document.getElementById('heatmapContainer');
        if (!container) return;

        const counts = [0,0,0,0,0,0,0];
        filtered.forEach(i => {
            if (!i.criado) return;
            const d = new Date(i.criado + 'T00:00:00');
            if (isNaN(d.getTime())) return;
            counts[d.getDay()]++;
        });

        const max = Math.max(1, ...counts);
        const totalChamados = counts.reduce((a,b)=>a+b,0);

        function colorFor(count) {
            if (count === 0) return 'var(--surface-muted)';
            const intensity = count / max;

            const start = [230, 245, 236]; // e6f5ec
            const end = [13, 85, 51]; // 0d5533
            const rgb = start.map((s, idx) => Math.round(s + (end[idx] - s) * intensity));
            return `rgb(${rgb.join(',')})`;
        }

        function textColorFor(count) {
            if (count === 0) {
                return document.body.classList.contains('theme-dark') ? '#f4fff6' : '#10231c';
            }
            const ratio = count / max;
            return ratio > 0.55 ? '#ffffff' : '#10231c';
        }

        let html = '<div class="heatmap-grid">';
        diasSemanaLabels.forEach((label, idx) => {
            const isSaturday = label === 'Sáb';
            const extraStyle = isSaturday ? 'font-weight:900; text-shadow:0 0 2px rgba(255,255,255,0.95);' : '';
            html += `<div class="heatmap-cell heatmap-head" style="${extraStyle}">${label}</div>`;
        });
        counts.forEach((count, idx) => {
            const pct = totalChamados > 0 ? ((count / totalChamados) * 100).toFixed(1) : 0;
            html += `<div class="heatmap-cell" data-count="${count}" data-tip="${diasSemanaLabels[idx]}: ${count} chamados (${pct}%)" style="background:${colorFor(count)}; color:${textColorFor(count)};">${count}</div>`;
        });
        html += '</div>';
        html += `<div class="heatmap-legend">Menos <div class="heatmap-legend-scale">
            <div style="background:${colorFor(0)};"></div>
            <div style="background:${colorFor(max*0.25)};"></div>
            <div style="background:${colorFor(max*0.5)};"></div>
            <div style="background:${colorFor(max*0.75)};"></div>
            <div style="background:${colorFor(max)};"></div>
        </div> Mais</div>`;

        container.innerHTML = html;
    }