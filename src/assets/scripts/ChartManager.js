    Chart.defaults.font.family = "'Inter', 'Segoe UI', Roboto, sans-serif";
    Chart.defaults.color = '#5a7268';
    Chart.defaults.plugins.tooltip.backgroundColor = '#10231c';
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 10;
    Chart.defaults.plugins.tooltip.titleFont = { weight: '600' };
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
    Chart.defaults.scale.grid.color = '#eef2ef';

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
        let totalFiltrados = filtered.length;
        let resolvidosCount = filtered.filter(i=>config.resolvedTypes.has(i.resolucao)).length;
        let criticosCount = filtered.filter(i=>config.criticalPriorities.has(i.prioridade)).length;
        let taxaResolucao = totalFiltrados > 0 ? Math.round((resolvidosCount / totalFiltrados) * 100) : 0;
        let setoresAtivos = Array.from(activeSectors.values()).filter(v=>v===true).length;
        let tempoMedioResolucao = calcularTempoMedioResolucao(filtered);
        const AGING_THRESHOLD_DAYS = 7;
        let agingCount = calcularAging(filtered, AGING_THRESHOLD_DAYS);

        let trendTotalHTML = '';
        let trendTempoHTML = '';
        if (!isMergedView && config.mes) {
            const anterior = getMesAnterior(config.mes, config.ano);
            if (anterior) {
                const savedMonths = getSavedMonths();
                const prevEntry = savedMonths[buildMonthKey(anterior.mes, anterior.ano)];
                if (prevEntry && prevEntry.issues && prevEntry.issues.length) {
                    const prevFiltered = getSelectFilteredIssues(prevEntry.issues);
                    trendTotalHTML = buildTrendBadge(totalFiltrados, prevFiltered.length, true);
                    const prevTempo = calcularTempoMedioResolucao(prevFiltered);
                    if (prevTempo.avgHours > 0 || tempoMedioResolucao.avgHours > 0) {
                        trendTempoHTML = buildTrendBadge(tempoMedioResolucao.avgHours, prevTempo.avgHours, true);
                    }
                }
            }
        }

        document.getElementById('statsGrid').innerHTML = `
            <div class="stat-card"><i class="fa-solid fa-ticket"></i><span class="info-tip" data-tip="Total de chamados que atendem aos filtros e setores selecionados no momento.">i</span><div class="stat-number">${totalFiltrados}</div><div class="stat-label">Chamados filtrados</div>${trendTotalHTML}</div>
            <div class="stat-card"><i class="fas fa-check-circle"></i><span class="info-tip" data-tip="Chamados que já possuem um tipo de resolução preenchido (ex: Corrigido, Cancelado, etc).">i</span><div class="stat-number">${resolvidosCount}</div><div class="stat-label">Resolvidos</div></div>
            <div class="stat-card"><i class="fas fa-percent"></i><span class="info-tip" data-tip="Percentual de chamados resolvidos em relação ao total filtrado (Resolvidos ÷ Filtrados).">i</span><div class="stat-number">${taxaResolucao}%</div><div class="stat-label">Taxa de resolução</div></div>
<!--            <div class="stat-card"><i class="fas fa-exclamation-triangle"></i><div class="stat-number">${criticosCount}</div><div class="stat-label">Prioridade crítica</div></div> -->
            <div class="stat-card"><i class="fas fa-building"></i><span class="info-tip" data-tip="Quantidade de setores ativos (visíveis) no gráfico de distribuição por setores.">i</span><div class="stat-number">${setoresAtivos}</div><div class="stat-label">Setores</div></div>
<!--            <div class="stat-card"><i class="fas fa-hourglass-half"></i><span class="info-tip" data-tip="Média de dias entre a criação e a última atualização dos chamados resolvidos. Como a planilha só registra datas (sem hora), o valor é uma aproximação por dia.">i</span><div class="stat-number">${tempoMedioResolucao.label}</div><div class="stat-label">Tempo médio de resolução</div>${trendTempoHTML}</div> -->
<!--           <div class="stat-card ${agingCount>0?'stat-card-alert':''}"><i class="fas fa-stopwatch"></i><span class="info-tip" data-tip="Chamados ainda sem resolução preenchida, abertos há mais de ${AGING_THRESHOLD_DAYS} dias (considerando a data de criação até hoje).">i</span><div class="stat-number">${agingCount}</div><div class="stat-label">Abertos há +${AGING_THRESHOLD_DAYS} dias</div></div> -->
        `;

        let setorMap = new Map();
        filtered.forEach(i=>{ let s = i.setor && i.setor.trim()!=='' ? i.setor : 'Não informado'; if(activeSectors.get(s)) setorMap.set(s,(setorMap.get(s)||0)+1); });
        let setorEntries = Array.from(setorMap.entries()).sort((a,b)=>b[1]-a[1]);
        let setorLabels = setorEntries.map(e=>e[0]);
        let setorData = setorEntries.map(e=>e[1]);
        let inactiveColor = '#d8dfda';
        let bgColors = setorLabels.map(label => activeSectors.get(label) === true ? (setorColorMap.get(label) || corDaPaletaSetor(0)) : inactiveColor);
        if(setorChart) setorChart.destroy();
        setorChart = new Chart(document.getElementById('setorChart'), {
            type: 'pie',
            data: {
                labels: setorLabels,
                datasets: [{
                    data: setorData,
                    backgroundColor: bgColors,
                    borderWidth: 2,
                    borderColor: '#ffffff',
                    hoverOffset: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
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
                    legend: {
                        position: 'right',
                        labels: {
                            boxWidth: 12,
                            boxHeight: 12,
                            padding: 8,
                            generateLabels: function(chart) {
                                const data = chart.data;
                                if (data.labels.length && data.datasets.length) {
                                    const total = data.datasets[0].data.reduce((a, b) => a + b, 0);
                                    return data.labels.map((label, i) => {
                                        const value = data.datasets[0].data[i];
                                        const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                                        const isActive = activeSectors.get(label) === true;
                                        return {
                                            text: `${label} (${percentage}%)`,
                                            fillStyle: data.datasets[0].backgroundColor[i],
                                            index: i,
                                            strokeStyle: isActive ? undefined : '#999',
                                            lineWidth: isActive ? 0 : 1,
                                            fontColor: document.body.classList.contains('theme-dark') ? '#f4fff6' : '#10231c'
                                        };
                                    });
                                }
                                return [];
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
                        },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const label = context.label || '';
                                    const value = context.raw || 0;
                                    const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                    const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                                    if (value === 0) return `${label}: 0 chamados (0%) - Setor desativado`;
                                    return `${label}: ${value} chamados (${percentage}%)`;
                                }
                            }
                        }
                    }
                }
            }
        });

        let relMap = new Map(); filtered.forEach(i=>relMap.set(i.relator,(relMap.get(i.relator)||0)+1));
        let topRel = Array.from(relMap.entries()).sort((a,b)=>b[1]-a[1]).slice(0,5);
        if(relatorChart) relatorChart.destroy();
        relatorChart = new Chart(document.getElementById('relatorChart'),{type:'bar',data:{labels:topRel.map(r=>r[0].length>22?r[0].substring(0,20)+'…':r[0]),datasets:[{label:'Chamados',data:topRel.map(r=>r[1]),backgroundColor:'#3f7fb6',borderRadius:8,maxBarThickness:42}]},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});

        let resolMap = new Map(); filtered.forEach(i=>resolMap.set(i.resolucao,(resolMap.get(i.resolucao)||0)+1));
        if(resolChart) resolChart.destroy();
        resolChart = new Chart(document.getElementById('resolucaoChart'),{type:'bar',data:{labels:Array.from(resolMap.keys()),datasets:[{label:'Quantidade',data:Array.from(resolMap.values()),backgroundColor:'#2fa066',borderRadius:8,maxBarThickness:42}]},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});

        let priMap = new Map(); filtered.forEach(i=>priMap.set(i.prioridade,(priMap.get(i.prioridade)||0)+1));
        let priLabels = priorityOrder.filter(p=>priMap.has(p)).concat(Array.from(priMap.keys()).filter(p=>!priorityOrder.includes(p)));
        if(prioridadeChart) prioridadeChart.destroy();
        prioridadeChart = new Chart(document.getElementById('prioridadeChart'),{type:'doughnut',data:{labels:priLabels,datasets:[{data:priLabels.map(p=>priMap.get(p)),backgroundColor:priLabels.map(p=>priorityColors[p]||'#93a89f'),borderWidth:2,borderColor:'#ffffff',hoverOffset:0}]},options:{responsive:true,maintainAspectRatio:true,cutout:'62%',plugins:{legend:{position:'right',labels:{boxWidth:12,boxHeight:12,padding:8}}}}});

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

        timelineChart = new Chart(timelineChartCanvas, {
            type: 'line',
            data: {
                labels: sortedDates.map(d => d.split('-').reverse().join('/')),
                datasets: [
                    {
                        label: 'Criados',
                        data: sortedDates.map(d => createdMap.get(d) || 0),
                        borderColor: '#3f7fb6',
                        backgroundColor: 'rgba(63,127,182,0.14)',
                        fill: true,
                        showLine: true,
                        tension: 0.35,
                        pointRadius: 3,
                        pointHoverRadius: 5,
                        borderWidth: 3,
                        pointBackgroundColor: '#3f7fb6',
                        pointBorderWidth: 1,
                        pointStyle: 'circle',
                        spanGaps: true,
                        cubicInterpolationMode: 'monotone'
                    },
                    {
                        label: 'Resolvidos',
                        data: sortedDates.map(d => timeMap.get(d) || 0),
                        borderColor: '#2fa066',
                        backgroundColor: 'rgba(47,160,102,0.14)',
                        fill: true,
                        showLine: true,
                        tension: 0.35,
                        pointRadius: 3,
                        pointHoverRadius: 5,
                        borderWidth: 3,
                        pointBackgroundColor: '#2fa066',
                        pointBorderWidth: 1,
                        pointStyle: 'circle',
                        spanGaps: true,
                        cubicInterpolationMode: 'monotone'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                elements: {
                    line: { capBezierPoints: true, cubicInterpolationMode: 'monotone' },
                    point: { radius: 3, hitRadius: 8, hoverRadius: 5 }
                },
                plugins: { legend: { position: 'bottom' } },
                scales: {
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
            const corFundo = cor.startsWith('#') ? cor + 'cc' : cor.replace('hsl(', 'hsla(').replace(')', ', 0.8)');
            return {
                label: setor,
                data: meses.map(m => monthSetorMap.get(m).get(setor) || 0),
                backgroundColor: corFundo,
                borderColor: cor,
                borderWidth: 1,
                fill: true,
                tension: 0.25,
                pointRadius: 1
            };
        });

        if (setorTimelineChart) setorTimelineChart.destroy();

        setorTimelineChart = new Chart(canvas, {
            type: 'line',
            data: { labels: mesLabels, datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12, padding: 8 } },
                    tooltip: { enabled: false, external: setorTimelineExternalTooltip }
                },
                scales: {
                    y: { beginAtZero: true, stacked: true, ticks: { precision: 0 } },
                    x: { stacked: true }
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
