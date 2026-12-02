// Insights.js — Smart Insights (Resumo Inteligente)
// Gera frases curtas a partir dos chamados já filtrados pelo dashboard (getFilteredData).
// Nada aqui inventa dados: toda frase vem de contagens reais e, quando o texto compara
// períodos, só aparece se o mês anterior estiver salvo e tiver volume suficiente.
// Depende de funções/variáveis globais de outros módulos:
//   State.js (config, isMergedView, activeSectors), Storage.js (getSavedMonths, buildMonthKey),
//   Filters.js (getSelectFilteredIssues), ChartManager.js (getMesAnterior, MESES_ORDEM, fmtPct,
//   pluralChamados).

    const SMART_INSIGHTS_MAX = 4;          // máximo de insights visíveis ao mesmo tempo
    const SMART_INSIGHTS_MIN_TOTAL = 3;    // abaixo disso não há amostra para qualquer conclusão
    const SMART_INSIGHTS_MIN_COMPARE = 5;  // mínimo de chamados (atual e anterior) para comparar períodos
    const SMART_INSIGHTS_STABLE_PCT = 5;   // variação menor que isso é tratada como "estável"
    const SMART_INSIGHTS_EMPTY_TEXT = 'Não há dados suficientes para gerar insights neste período.';

    let smartInsightsLastHtml = null;

    // ---------- utilitários ----------
    function siEscape(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function siStrong(value) { return `<strong>${siEscape(value)}</strong>`; }
    function siSetor(issue) { return issue.setor && issue.setor.trim() !== '' ? issue.setor : 'Não informado'; }
    function siFmtDate(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
        return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
    }
    function siFmtDayMonth(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
        return m ? `${m[3]}/${m[2]}` : '';
    }
    function siCountBy(issues, keyFn) {
        const map = new Map();
        issues.forEach(i => {
            const k = keyFn(i);
            if (k === null || k === undefined || k === '') return;
            map.set(k, (map.get(k) || 0) + 1);
        });
        return map;
    }
    // Retorna { top: [nomes empatados no 1º lugar], count } ou null
    function siLeaders(map) {
        if (!map.size) return null;
        const max = Math.max(...map.values());
        const top = [...map.entries()].filter(e => e[1] === max).map(e => e[0]);
        return { top, count: max };
    }
    function siJoinNames(names) {
        const quoted = names.map(siStrong);
        if (quoted.length <= 1) return quoted[0] || '';
        return quoted.slice(0, -1).join(', ') + ' e ' + quoted[quoted.length - 1];
    }
    function siPctNumber(value) { return Math.round(Math.abs(value)); }

    // Em um mês que ainda está em andamento, compara com o mesmo intervalo de dias do mês
    // anterior (período equivalente) em vez do mês inteiro — evita "queda" artificial.
    function siPartialDayCutoff() {
        const idx = MESES_ORDEM.indexOf(config.mes);
        const year = parseInt(config.ano, 10);
        if (idx === -1 || isNaN(year)) return null;
        const today = new Date();
        if (today.getFullYear() !== year || today.getMonth() !== idx) return null;
        const lastDay = new Date(year, idx + 1, 0).getDate();
        return today.getDate() < lastDay ? today.getDate() : null;
    }

    // Mês anterior filtrado com os mesmos filtros ativos. Retorna null quando não há base de
    // comparação (visão de vários meses, mês anterior não salvo, etc.).
    function siGetPreviousPeriod() {
        if (isMergedView || !config.mes) return null;
        const anterior = getMesAnterior(config.mes, config.ano);
        if (!anterior) return null;
        const entry = getSavedMonths()[buildMonthKey(anterior.mes, anterior.ano)];
        if (!entry || !Array.isArray(entry.issues) || !entry.issues.length) return null;

        let issues = getSelectFilteredIssues(entry.issues)
            // mesmo critério da visão atual: setores desativados na rosca ficam de fora
            .filter(i => activeSectors.get(siSetor(i)) !== false);
        const cutoff = siPartialDayCutoff();
        if (cutoff) {
            issues = issues.filter(i => {
                const day = parseInt((i.criado || '').slice(8, 10), 10);
                return !isNaN(day) && day <= cutoff;
            });
        }
        const label = anterior.mes;
        return {
            issues,
            label,
            scope: cutoff ? `aos dias 1 a ${cutoff} de ${label}` : `a ${label}`,
            chip: cutoff ? `vs. ${label} (dias 1–${cutoff})` : `vs. ${label}`
        };
    }

    // ---------- geração dos candidatos ----------
    // Cada candidato: { id, kind: 'comparison'|'fact', tone: 'bad'|'good'|'neutral', icon, score, html, metric: { value, context } }
    function buildSmartInsights(filtered) {
        const total = filtered.length;
        if (total < SMART_INSIGHTS_MIN_TOTAL) return [];

        const relFixed = document.getElementById('filterRelator').value !== 'all';
        const setFixed = document.getElementById('filterSetor').value !== 'all';
        const priFixed = document.getElementById('filterPrioridade').value !== 'all';
        const resFixed = document.getElementById('filterResolucao').value !== 'all';

        const candidates = [];
        const prev = siGetPreviousPeriod();
        const canCompare = !!prev && prev.issues.length >= SMART_INSIGHTS_MIN_COMPARE && total >= SMART_INSIGHTS_MIN_COMPARE;

        // 1) Variação de volume vs. período anterior
        if (canCompare) {
            const pct = ((total - prev.issues.length) / prev.issues.length) * 100;
            const arrow = pct > 0 ? 'fa-arrow-up' : 'fa-arrow-down';
            if (Math.abs(pct) < SMART_INSIGHTS_STABLE_PCT) {
                candidates.push({
                    id: 'volume', kind: 'comparison', tone: 'neutral', icon: 'fa-equals', score: 60,
                    html: `O volume de chamados ficou ${siStrong('estável')} em relação ${siEscape(prev.scope)} (${siStrong(total)} contra ${siStrong(prev.issues.length)}).`,
                    metric: { value: `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${siPctNumber(pct)}%`, context: prev.chip }
                });
            } else {
                const up = pct > 0;
                candidates.push({
                    id: 'volume', kind: 'comparison', tone: up ? 'bad' : 'good', icon: arrow, score: 100,
                    html: `O volume de chamados ${siStrong((up ? 'aumentou ' : 'diminuiu ') + siPctNumber(pct) + '%')} em relação ${siEscape(prev.scope)} (de ${siStrong(prev.issues.length)} para ${siStrong(total)}).`,
                    metric: { value: `${up ? '+' : '−'}${siPctNumber(pct)}%`, context: prev.chip }
                });
            }
        }

        // 2) Setor com maior variação absoluta vs. período anterior
        if (canCompare && !setFixed) {
            const cur = siCountBy(filtered, siSetor);
            const old = siCountBy(prev.issues, siSetor);
            let best = null;
            cur.forEach((n, setor) => {
                const before = old.get(setor) || 0;
                if (before < SMART_INSIGHTS_MIN_COMPARE) return;
                const delta = n - before;
                const pct = (delta / before) * 100;
                if (Math.abs(delta) < 3 || Math.abs(pct) < 20) return;
                if (!best || Math.abs(delta) > Math.abs(best.delta)) best = { setor, n, before, delta, pct };
            });
            if (best) {
                const up = best.delta > 0;
                candidates.push({
                    id: 'sector-change', kind: 'comparison', tone: up ? 'bad' : 'good',
                    icon: up ? 'fa-arrow-up' : 'fa-arrow-down', score: 85,
                    html: `No setor ${siStrong(best.setor)}, os chamados ${siStrong((up ? 'aumentaram ' : 'diminuíram ') + siPctNumber(best.pct) + '%')} (de ${siStrong(best.before)} para ${siStrong(best.n)}).`,
                    metric: { value: `${up ? '+' : '−'}${siPctNumber(best.pct)}%`, context: `${best.setor} ${prev.chip}` }
                });
            }
        }

        // 3) Prioridades críticas
        if (!priFixed && config.criticalPriorities && config.criticalPriorities.size) {
            const crit = filtered.filter(i => config.criticalPriorities.has(i.prioridade));
            if (crit.length) {
                const names = [...new Set(crit.map(i => i.prioridade))]
                    .sort((a, b) => {
                        const ia = priorityOrder.indexOf(a), ib = priorityOrder.indexOf(b);
                        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
                    });
                const share = (crit.length / total) * 100;
                candidates.push({
                    id: 'critical', kind: 'fact', tone: share >= 10 ? 'bad' : 'neutral', icon: 'fa-exclamation-triangle', score: 90,
                    html: `${siStrong(fmtPct(share))} dos chamados filtrados têm prioridade ${siJoinNames(names)} (${siStrong(crit.length)} ${pluralChamados(crit.length)}).`,
                    metric: { value: fmtPct(share), context: 'dos chamados filtrados' }
                });
            } else if (total >= SMART_INSIGHTS_MIN_COMPARE) {
                candidates.push({
                    id: 'critical', kind: 'fact', tone: 'good', icon: 'fa-check-circle', score: 55,
                    html: `Nenhum dos ${siStrong(total)} chamados filtrados tem prioridade crítica.`,
                    metric: { value: '0', context: 'chamados críticos' }
                });
            }
        }

        // 4) Pendências (sem resolução registrada)
        if (!resFixed) {
            const pending = filtered.filter(i => !i.resolucao);
            if (pending.length) {
                const dates = pending.map(i => i.criado).filter(Boolean).sort();
                const oldest = dates.length ? siFmtDate(dates[0]) : '';
                candidates.push({
                    id: 'pending', kind: 'fact', tone: 'bad', icon: 'fa-hourglass-half', score: 75,
                    html: `Há ${siStrong(pending.length + ' ' + pluralChamados(pending.length))} sem resolução registrada` +
                          (oldest ? `; o mais antigo foi criado em ${siStrong(oldest)}.` : '.'),
                    metric: { value: String(pending.length), context: 'sem resolução' }
                });
            } else {
                candidates.push({
                    id: 'pending', kind: 'fact', tone: 'good', icon: 'fa-check-circle', score: 50,
                    html: `Todos os chamados filtrados têm resolução registrada.`,
                    metric: { value: '0', context: 'pendentes' }
                });
            }
        }

        // 5) Setor com maior volume (ignora "Não informado", tratado como qualidade de dados)
        const setorCounts = siCountBy(filtered, siSetor);
        if (!setFixed && setorCounts.size >= 2) {
            const named = new Map([...setorCounts].filter(e => e[0] !== 'Não informado'));
            const lead = siLeaders(named);
            if (lead) {
                const pct = (lead.count / total) * 100;
                const html = lead.top.length === 1
                    ? `O setor ${siStrong(lead.top[0])} tem o maior volume de chamados: ${siStrong(fmtPct(pct))} do total (${siStrong(lead.count)} de ${total}).`
                    : `Os setores ${siJoinNames(lead.top)} lideram o volume, com ${siStrong(lead.count)} ${pluralChamados(lead.count)} cada.`;
                candidates.push({ id: 'top-sector', kind: 'fact', tone: 'neutral', icon: 'fa-building', score: 80, html,
                    metric: lead.top.length === 1 ? { value: fmtPct(pct), context: 'do total' } : { value: String(lead.count), context: 'chamados cada' } });
            }
        }

        // 6) Qualidade de dados: chamados sem setor
        if (!setFixed) {
            const semSetor = setorCounts.get('Não informado') || 0;
            const share = (semSetor / total) * 100;
            if (semSetor >= 3 && share >= 15) {
                candidates.push({
                    id: 'no-sector', kind: 'fact', tone: 'bad', icon: 'fa-info-circle', score: 65,
                    html: `${siStrong(fmtPct(share))} dos chamados (${siStrong(semSetor)}) não têm setor informado, o que limita a análise por setor.`,
                    metric: { value: fmtPct(share), context: 'sem setor informado' }
                });
            }
        }

        // 7) Relator com maior volume
        if (!relFixed) {
            const relCounts = siCountBy(filtered, i => (i.relator && String(i.relator).trim()) || null);
            if (relCounts.size >= 2) {
                const lead = siLeaders(relCounts);
                const pct = (lead.count / total) * 100;
                const html = lead.top.length === 1
                    ? `O relator com maior volume é ${siStrong(lead.top[0])}, com ${siStrong(lead.count)} ${pluralChamados(lead.count)} (${siStrong(fmtPct(pct))}).`
                    : `Os relatores ${siJoinNames(lead.top)} têm o maior volume, com ${siStrong(lead.count)} ${pluralChamados(lead.count)} cada.`;
                candidates.push({ id: 'top-reporter', kind: 'fact', tone: 'neutral', icon: 'fa-user-friends', score: 70, html,
                    metric: lead.top.length === 1 ? { value: fmtPct(pct), context: 'dos chamados' } : { value: String(lead.count), context: 'chamados cada' } });
            }
        }

        // 8) Dia de pico de abertura (só quando destoa de verdade da média)
        const dayCounts = siCountBy(filtered, i => i.criado || null);
        if (dayCounts.size >= 5) {
            const lead = siLeaders(dayCounts);
            const withDate = [...dayCounts.values()].reduce((a, b) => a + b, 0);
            const avg = withDate / dayCounts.size;
            if (lead.top.length === 1 && lead.count >= 3 && lead.count >= avg * 2) {
                const ratio = (lead.count / avg).toFixed(1).replace('.', ',').replace(',0', '');
                candidates.push({
                    id: 'peak-day', kind: 'fact', tone: 'neutral', icon: 'fa-calendar-day', score: 50,
                    html: `O pico de abertura foi em ${siStrong(siFmtDayMonth(lead.top[0]))}, com ${siStrong(lead.count + ' ' + pluralChamados(lead.count))} (${siStrong(ratio + '×')} a média dos dias com registro).`,
                    metric: { value: siFmtDayMonth(lead.top[0]), context: 'dia de pico' }
                });
            }
        }

        // Seleção: ordena por relevância e limita; no máximo 2 comparativos para manter variedade
        candidates.sort((a, b) => b.score - a.score);
        const picked = [];
        let comparisons = 0;
        for (const c of candidates) {
            if (picked.length >= SMART_INSIGHTS_MAX) break;
            if (c.kind === 'comparison') {
                if (comparisons >= 2) continue;
                comparisons++;
            }
            picked.push(c);
        }
        return picked;
    }

    // ---------- renderização ----------
    function siKindLabel(insight) {
        if (insight.kind === 'comparison') return 'Comparativo';
        return insight.tone === 'bad' ? 'Atenção' : 'Observação';
    }

    function renderInsightItem(insight, index) {
        return `<li class="insight-item insight-${insight.tone}">` +
            `<div class="insight-item-label">Insight ${index + 1}<span class="insight-item-kind insight-kind-${insight.kind}">${siKindLabel(insight)}</span></div>` +
            `<p class="insight-item-text">${insight.html}</p>` +
            `<div class="insight-item-meta">` +
                `<span class="insight-item-icon" aria-hidden="true"><i class="fas ${insight.icon}"></i></span>` +
                `<span class="insight-item-value">${siEscape(insight.metric.value)}</span>` +
                `<span class="insight-item-context">${siEscape(insight.metric.context)}</span>` +
            `</div>` +
        `</li>`;
    }

    function renderSmartInsights(filtered) {
        const section = document.getElementById('smartInsights');
        const list = document.getElementById('smartInsightsList');
        const scope = document.getElementById('smartInsightsScope');
        if (!section || !list) return;

        let insights = [];
        try {
            insights = buildSmartInsights(filtered || []);
        } catch (err) {
            // Um erro aqui nunca deve derrubar o restante do dashboard
            console.error('[Smart Insights]', err);
            insights = [];
        }

        const total = filtered ? filtered.length : 0;
        if (scope) scope.textContent = total ? `${total} ${pluralChamados(total)} nos filtros atuais` : '';

        const html = insights.length
            ? insights.map(renderInsightItem).join('')
            : `<li class="insight-empty"><i class="fas fa-info-circle" aria-hidden="true"></i> ${SMART_INSIGHTS_EMPTY_TEXT}</li>`;

        // Evita reanimar/redesenhar quando o resultado é idêntico (ex.: digitação na busca)
        if (html === smartInsightsLastHtml) return;
        const isFirstRender = smartInsightsLastHtml === null;
        smartInsightsLastHtml = html;
        list.innerHTML = html;

        if (!isFirstRender) {
            list.classList.remove('is-updating');
            void list.offsetWidth; // reinicia a animação curta de opacidade
            list.classList.add('is-updating');
        }
    }
