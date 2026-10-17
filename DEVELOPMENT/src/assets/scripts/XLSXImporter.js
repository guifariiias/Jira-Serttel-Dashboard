// XLSXImporter.js — importação manual de meses via arquivo .xlsx ou .json
// Lê e valida a planilha (biblioteca XLSX/SheetJS, já carregada no index.html) ou o
// arquivo JSON (lista de chamados no mesmo formato usado em MonthsData.js), converte
// os registros para o formato interno e grava o mês resultante usando o sistema de
// biblioteca já existente (Storage.js: getSavedMonths/saveMonth/buildMonthKey).
// Não cria uma nova chave de localStorage nem um segundo sistema de meses.

    const IMPORT_MONTH_NAMES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const IMPORT_REQUIRED_FIELDS = ['chave','resumo','setor','relator','prioridade','resolucao','criado','atualizado'];

    let importPendingIssues = null;
    let importPendingMonth = null;
    let importPendingAno = null;
    let importRequestToken = 0;
    let importFileType = 'xlsx'; // 'xlsx' ou 'json' — controla qual campo/leitor é usado em processImport()
    let importJsonMode = 'file'; // 'file' ou 'text' — só relevante quando importFileType === 'json'
    let importJsonTextTimer = null;
    const IMPORT_PANEL_TRANSITION_MS = 180;

    // -------------------- Transição animada ao trocar de painel (ex.: XLSX <-> JSON, arquivo <-> texto) --------------------
    function hideImportPanel(el) {
        if (!el || el.classList.contains('import-panel-hidden')) return;
        el.classList.add('import-panel-hiding');
        setTimeout(() => {
            el.classList.add('import-panel-hidden');
            el.classList.remove('import-panel-hiding');
        }, IMPORT_PANEL_TRANSITION_MS);
    }
    function showImportPanel(el) {
        if (!el) return;
        el.classList.remove('import-panel-hiding');
        if (!el.classList.contains('import-panel-hidden')) return; // já visível
        el.classList.remove('import-panel-hidden');
        el.classList.add('import-panel-enter');
        void el.offsetWidth; // força reflow para a transição realmente animar a partir do estado "enter"
        requestAnimationFrame(() => el.classList.remove('import-panel-enter'));
    }
    // Troca painéis em sequência (esconde tudo, só então revela o novo conteúdo) em vez de
    // um crossfade onde os dois lados ficam visíveis ao mesmo tempo — isso evitava um "pulo"
    // de layout (o modal cresce/encolhe de repente) enquanto os dois painéis ocupavam espaço
    // simultaneamente. onMidpoint roda exatamente no instante em que o conteúdo antigo já
    // saiu do fluxo e o novo ainda não entrou (usado para trocar de largura sem solavanco).
    function crossfadePanels(hideEls, showEls, onMidpoint) {
        const toHide = (hideEls || []).filter(el => el && !el.classList.contains('import-panel-hidden'));
        const reveal = () => {
            if (typeof onMidpoint === 'function') onMidpoint();
            (showEls || []).forEach(showImportPanel);
        };
        if (!toHide.length) { reveal(); return; }
        toHide.forEach(el => el.classList.add('import-panel-hiding'));
        setTimeout(() => {
            toHide.forEach(el => { el.classList.add('import-panel-hidden'); el.classList.remove('import-panel-hiding'); });
            reveal();
        }, IMPORT_PANEL_TRANSITION_MS);
    }

    // -------------------- Alternância entre planilha e JSON --------------------
    function setImportType(type) {
        if (type !== 'xlsx' && type !== 'json') return;
        importFileType = type;

        const btnXlsx = document.getElementById('importTypeBtnXlsx');
        const btnJson = document.getElementById('importTypeBtnJson');
        if (btnXlsx) { btnXlsx.classList.toggle('active', type === 'xlsx'); btnXlsx.setAttribute('aria-selected', String(type === 'xlsx')); }
        if (btnJson) { btnJson.classList.toggle('active', type === 'json'); btnJson.setAttribute('aria-selected', String(type === 'json')); }

        const fieldXlsx = document.getElementById('importFieldFileXlsx');
        const fieldJson = document.getElementById('importFieldFileJson');
        const helpXlsx = document.getElementById('importColumnsHelp');
        const helpJson = document.getElementById('importJsonHelp');
        const jsonModeToggle = document.getElementById('importJsonModeToggle');

        if (type === 'xlsx') {
            crossfadePanels([fieldJson, jsonModeToggle], [fieldXlsx]);
            crossfadePanels([helpJson], [helpXlsx]);
        } else {
            crossfadePanels([fieldXlsx], [fieldJson, jsonModeToggle]);
            crossfadePanels([helpXlsx], [helpJson]);
        }

        resetImportForm();
        renderImportStatus([]);
    }

    // -------------------- Alternância entre enviar arquivo JSON e colar o código --------------------
    function setImportJsonMode(mode) {
        if (mode !== 'file' && mode !== 'text') return;
        importJsonMode = mode;

        const btnFile = document.getElementById('importJsonModeBtnFile');
        const btnText = document.getElementById('importJsonModeBtnText');
        if (btnFile) { btnFile.classList.toggle('active', mode === 'file'); btnFile.setAttribute('aria-selected', String(mode === 'file')); }
        if (btnText) { btnText.classList.toggle('active', mode === 'text'); btnText.setAttribute('aria-selected', String(mode === 'text')); }

        const fieldJson = document.getElementById('importFieldFileJson');
        const fileWrap = document.getElementById('importJsonFileWrap');
        const textWrap = document.getElementById('importJsonTextWrap');
        const hideEl = mode === 'file' ? textWrap : fileWrap;
        const showEl = mode === 'file' ? fileWrap : textWrap;

        // A largura do campo (compacto no modo arquivo, para ficar alinhado com o campo do
        // XLSX; largura total no modo texto, para caber a área de código) só muda no meio da
        // troca, quando nenhum dos dois conteúdos está visível — assim não há solavanco.
        crossfadePanels([hideEl], [showEl], () => {
            if (fieldJson) fieldJson.classList.toggle('import-field-file-wide', mode === 'text');
        });

        resetImportForm();
        renderImportStatus([]);
    }

    // -------------------- Alteração do texto colado (com debounce) --------------------
    function onImportJsonTextChange() {
        clearTimeout(importJsonTextTimer);
        importJsonTextTimer = setTimeout(processImport, 400);
    }

    // -------------------- Cabeçalhos --------------------
    // Normaliza nomes de colunas para comparação: remove acentos, sufixos entre parênteses
    // (ex.: "Atualizado(a)") e qualquer espaço/pontuação, para aceitar variações de exportação do Jira.
    function normalizeHeader(h) {
        return String(h || '')
            .trim()
            .toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/\(.*?\)/g, '')
            .replace(/[^a-z0-9]/g, '');
    }

    // -------------------- Datas --------------------
    function excelSerialToDate(serial) {
        const utcDays = Math.floor(serial - 25569);
        const utcValue = utcDays * 86400;
        return new Date(utcValue * 1000);
    }
    function formatDateISO(d) {
        if (!(d instanceof Date) || isNaN(d.getTime())) return '';
        const y = d.getUTCFullYear();
        const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
        const da = String(d.getUTCDate()).padStart(2, '0');
        return `${y}-${mo}-${da}`;
    }
    function normalizeDateValue(value) {
        if (value === null || value === undefined || value === '') return '';
        if (value instanceof Date) return formatDateISO(value);
        if (typeof value === 'number' && isFinite(value)) return formatDateISO(excelSerialToDate(value));
        const str = String(value).trim();
        let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
        // Aceita tanto DD/MM/AAAA quanto MM/DD/AAAA. Quando um dos dois primeiros
        // componentes não pode ser mês (> 12), ele é assumido como dia e o outro como mês.
        // Quando ambos são <= 12 (ambíguo), assume-se o padrão brasileiro DD/MM/AAAA.
        m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (m) {
            const a = parseInt(m[1], 10);
            const b = parseInt(m[2], 10);
            const year = m[3];
            const aCanBeMonth = a >= 1 && a <= 12;
            const bCanBeMonth = b >= 1 && b <= 12;
            let day, month;
            if (!aCanBeMonth && bCanBeMonth) { day = a; month = b; }
            else if (aCanBeMonth && !bCanBeMonth) { month = a; day = b; }
            else if (aCanBeMonth && bCanBeMonth) { day = a; month = b; }
            else return '';
            if (month < 1 || month > 12 || day < 1 || day > 31) return '';
            return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
        return '';
    }

    // -------------------- Leitura do arquivo --------------------
    // Exportações do Jira costumam trazer mais de uma aba (ex.: "About" com metadados da consulta
    // e "Your Jira Issues" com os chamados). Escolhe a aba cujo cabeçalho mais se aproxima do
    // formato esperado, em vez de assumir sempre a primeira aba.
    function pickIssuesSheet(workbook) {
        let best = [];
        let bestScore = -1;
        workbook.SheetNames.forEach(name => {
            const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { defval: '', raw: true });
            if (!rows.length) return;
            const headers = Object.keys(rows[0]).map(normalizeHeader);
            const score = IMPORT_REQUIRED_FIELDS.filter(f => headers.includes(f)).length;
            if (score > bestScore) { bestScore = score; best = rows; }
        });
        return best;
    }

    function readXLSXFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array', cellDates: true });
                    resolve(pickIssuesSheet(workbook));
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = () => reject(new Error('read-error'));
            reader.readAsArrayBuffer(file);
        });
    }

    // -------------------- Leitura do JSON (arquivo ou texto colado) --------------------
    // Espera uma lista (array) de chamados com os mesmos campos usados em MonthsData.js
    // (chave, resumo, setor, relator, prioridade, resolucao, criado, atualizado). Também
    // aceita a lista dentro de um objeto (ex.: {"issues":[...]} ou {"dados":[...]}), para
    // facilitar reaproveitar um export feito a partir de outra tela do sistema.
    function parseJSONRows(text) {
        let parsed;
        try {
            parsed = JSON.parse(text);
        } catch (err) {
            throw new Error('json-invalido');
        }
        let rows = null;
        if (Array.isArray(parsed)) rows = parsed;
        else if (parsed && Array.isArray(parsed.issues)) rows = parsed.issues;
        else if (parsed && Array.isArray(parsed.dados)) rows = parsed.dados;
        if (!rows) throw new Error('formato-invalido');
        return rows;
    }
    function readJSONFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    resolve(parseJSONRows(e.target.result));
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = () => reject(new Error('read-error'));
            reader.readAsText(file);
        });
    }

    // -------------------- Mapeamento de colunas --------------------
    function mapRowsToIssues(rows) {
        if (!rows.length) return { issues: [], missingFields: IMPORT_REQUIRED_FIELDS.slice() };
        const headerMap = {};
        Object.keys(rows[0]).forEach(h => {
            const norm = normalizeHeader(h);
            if (IMPORT_REQUIRED_FIELDS.includes(norm) && !headerMap[norm]) headerMap[norm] = h;
        });
        const missingFields = IMPORT_REQUIRED_FIELDS.filter(f => !headerMap[f]);
        if (missingFields.length) return { issues: [], missingFields };

        const issues = rows.map(row => {
            const criado = normalizeDateValue(row[headerMap.criado]);
            const atualizadoRaw = normalizeDateValue(row[headerMap.atualizado]);
            return {
                chave: String(row[headerMap.chave] ?? '').trim(),
                resumo: String(row[headerMap.resumo] ?? '').trim(),
                setor: String(row[headerMap.setor] ?? '').trim(),
                relator: String(row[headerMap.relator] ?? '').trim(),
                prioridade: String(row[headerMap.prioridade] ?? '').trim(),
                resolucao: String(row[headerMap.resolucao] ?? '').trim(),
                criado,
                atualizado: atualizadoRaw || criado
            };
        }).filter(i => i.chave !== '');

        return { issues, missingFields: [] };
    }

    // -------------------- Agrupamento/validação por mês --------------------
    // As exportações do Jira usadas neste projeto são filtradas pela data de atualização/resolução
    // do chamado, não pela data de criação — um chamado pode ter sido criado em um mês anterior e
    // resolvido/atualizado no mês exportado. Por isso o mês da planilha é validado por "atualizado".
    function groupIssuesByField(issues, field) {
        const groups = new Map();
        issues.forEach(i => {
            const val = i[field];
            if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
                const ym = val.slice(0, 7);
                groups.set(ym, (groups.get(ym) || 0) + 1);
            }
        });
        return groups;
    }
    function monthYearToYM(mesNome, ano) {
        const idx = IMPORT_MONTH_NAMES.indexOf(mesNome);
        if (idx === -1) return null;
        return `${ano}-${String(idx + 1).padStart(2, '0')}`;
    }
    function ymToLabel(ym) {
        const [ano, mm] = ym.split('-');
        const idx = parseInt(mm, 10) - 1;
        return `${IMPORT_MONTH_NAMES[idx] || mm}/${ano}`;
    }

    // -------------------- Agregados (mesma lógica de Months.js) --------------------
    function computeImportAggregates(issues) {
        const resolvedTypes = [...new Set(issues.map(i => i.resolucao).filter(Boolean))];
        const criticalPriorities = [...new Set(issues.map(i => i.prioridade).filter(p => /critica|gravíssima/i.test(p)))];
        const activeSectors = [...new Set(issues.map(i => i.setor && i.setor.trim() !== '' ? i.setor : 'Não informado'))];
        return { resolvedTypes, criticalPriorities, activeSectors };
    }
    function computeImportPeriod(mesNome, ano) {
        const idx = IMPORT_MONTH_NAMES.indexOf(mesNome);
        const mm = String(idx + 1).padStart(2, '0');
        const lastDay = new Date(Date.UTC(parseInt(ano, 10), idx + 1, 0)).getUTCDate();
        return { dataInicio: `01/${mm}/${ano}`, dataFim: `${String(lastDay).padStart(2, '0')}/${mm}/${ano}` };
    }

    // -------------------- Disponibilidade de meses no formulário --------------------
    function populateImportYearOptions() {
        const yearSelect = document.getElementById('importAno');
        if (!yearSelect) return;
        const years = [2026];
        const prevValue = yearSelect.value;
        yearSelect.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
        yearSelect.value = years.map(String).includes(prevValue) ? prevValue : String(years[0]);
    }

    function refreshImportAvailability() {
        populateImportYearOptions();
        const mesSelect = document.getElementById('importMes');
        const anoSelect = document.getElementById('importAno');
        if (!mesSelect || !anoSelect) return;
        const ano = anoSelect.value;
        const saved = getSavedMonths();
        const prevValue = mesSelect.value;
        mesSelect.innerHTML = IMPORT_MONTH_NAMES.map(mes => {
            const key = buildMonthKey(mes, ano);
            const taken = !!saved[key];
            return `<option value="${mes}" ${taken ? 'disabled' : ''}>${mes}${taken ? ' — Já cadastrado' : ''}</option>`;
        }).join('');
        const stillValid = Array.from(mesSelect.options).some(o => o.value === prevValue && !o.disabled);
        mesSelect.value = stillValid ? prevValue : '';
        processImport();
    }

    // -------------------- Fluxo de processamento/validação --------------------
    function onImportFileChange() {
        const fileInput = importFileType === 'json' ? document.getElementById('importFileJson') : document.getElementById('importFile');
        const label = importFileType === 'json' ? document.getElementById('importFileJsonLabel') : document.getElementById('importFileLabel');
        const file = fileInput && fileInput.files && fileInput.files[0];
        if (label) label.textContent = file ? file.name : 'Selecionar arquivo';
        processImport();
    }

    async function processImport() {
        const myToken = ++importRequestToken;
        const isJson = importFileType === 'json';
        const isJsonText = isJson && importJsonMode === 'text';
        const mesSelect = document.getElementById('importMes');
        const anoSelect = document.getElementById('importAno');
        const importBtn = document.getElementById('btnImportMonth');
        const previewEl = document.getElementById('importPreview');
        const actionsEl = document.getElementById('importActions');

        importPendingIssues = null;
        importPendingMonth = null;
        importPendingAno = null;
        if (previewEl) previewEl.innerHTML = '';
        if (importBtn) importBtn.disabled = true;

        const mes = mesSelect ? mesSelect.value : '';
        const ano = anoSelect ? anoSelect.value : '';

        // Fonte dos dados: arquivo (.xlsx ou .json) ou, no caso do JSON, texto colado diretamente.
        let file = null;
        let jsonText = '';
        let sourceLabel = '';
        if (isJsonText) {
            const textarea = document.getElementById('importJsonText');
            jsonText = textarea ? textarea.value.trim() : '';
            sourceLabel = 'Código colado';
        } else {
            const fileInput = document.getElementById(isJson ? 'importFileJson' : 'importFile');
            file = fileInput && fileInput.files && fileInput.files[0];
            sourceLabel = file ? file.name : '';
        }
        const hasInput = isJsonText ? jsonText.length > 0 : !!file;

        if (!mes || !ano || !hasInput) {
            if (actionsEl) actionsEl.classList.remove('visible');
            renderImportStatus([]);
            return;
        }
        // Só exibe os botões de ação (Cancelar/Confirmar) quando há de fato dados em
        // processamento, evitando um "Importar mês" sempre visível e desabilitado na tela.
        if (actionsEl) actionsEl.classList.add('visible');

        if (!isJsonText) {
            const extOk = isJson ? /\.json$/i.test(file.name) : /\.xlsx$/i.test(file.name);
            if (!extOk) {
                renderImportStatus([`error:Arquivo inválido.\n\nSelecione um arquivo no formato .${isJson ? 'json' : 'xlsx'}.`]);
                return;
            }
        }

        const key = buildMonthKey(mes, ano);
        if (getSavedMonths()[key]) {
            renderImportStatus([`error:Este mês já está cadastrado.\n\n${mes}/${ano} já está disponível no sistema e não pode ser importado novamente.`]);
            return;
        }

        showLoadingOverlay(isJsonText ? 'Processando código JSON...' : (isJson ? 'Processando arquivo JSON...' : 'Processando planilha...'));
        let rows;
        try {
            if (isJsonText) rows = parseJSONRows(jsonText);
            else if (isJson) rows = await readJSONFile(file);
            else rows = await readXLSXFile(file);
        } catch (err) {
            hideLoadingOverlay(0);
            if (myToken !== importRequestToken) return;
            let msg;
            if (isJson) {
                if (err && err.message === 'formato-invalido') {
                    msg = 'error:Formato de JSON inválido.\n\nO conteúdo deve ser uma lista de chamados (ou um objeto com a lista em "issues" ou "dados").';
                } else {
                    msg = `error:Não foi possível interpretar o ${isJsonText ? 'código colado' : 'arquivo'}.\n\nVerifique se ${isJsonText ? 'o texto colado é' : 'o arquivo está íntegro e é'} um JSON válido.`;
                }
            } else {
                msg = 'error:Não foi possível ler a planilha.\n\nVerifique se o arquivo está íntegro.';
            }
            renderImportStatus([msg]);
            return;
        }
        if (myToken !== importRequestToken) return;

        if (!rows.length) {
            hideLoadingOverlay(0);
            renderImportStatus([`error:${isJsonText ? 'O código colado' : 'O arquivo'} não contém chamados para importar.`]);
            return;
        }

        const { issues, missingFields } = mapRowsToIssues(rows);
        if (missingFields.length) {
            hideLoadingOverlay(0);
            const modelo = isJson ? 'o formato de JSON utilizado pelo dashboard (campos chave, resumo, setor, relator, prioridade, resolucao, criado e atualizado)' : 'o modelo utilizado pelo dashboard';
            renderImportStatus([`error:${isJsonText ? 'O código colado' : 'O arquivo'} não possui todos os campos necessários.\n\nVerifique se ele segue ${modelo}.`]);
            return;
        }
        if (!issues.length) {
            hideLoadingOverlay(0);
            renderImportStatus([`error:${isJsonText ? 'O código colado' : 'O arquivo'} não contém chamados para importar.`]);
            return;
        }

        showLoadingOverlay(`Validando ${issues.length} chamados...`);

        const invalidDates = issues.filter(i => !i.criado || !i.atualizado).length;
        if (invalidDates > 0) {
            hideLoadingOverlay(0);
            renderImportStatus([`error:Não foi possível reconhecer a data de criação ou atualização em ${invalidDates} registro(s).\n\nVerifique o formato das datas na planilha (utilize DD/MM/AAAA).`]);
            return;
        }

        const groups = groupIssuesByField(issues, 'atualizado');
        const targetYM = monthYearToYM(mes, ano);
        const ymKeys = [...groups.keys()];

        if (ymKeys.length > 1) {
            hideLoadingOverlay(0);
            const detail = ymKeys.map(ym => `${ymToLabel(ym)}: ${groups.get(ym)} chamados`).join('\n');
            renderImportStatus([`error:A planilha contém dados de mais de um mês.\n\n${detail}\n\nSelecione uma planilha contendo somente o mês escolhido.`]);
            return;
        }
        if (ymKeys.length === 0 || ymKeys[0] !== targetYM) {
            hideLoadingOverlay(0);
            const found = ymKeys.length ? ymToLabel(ymKeys[0]) : 'nenhuma data reconhecida';
            renderImportStatus([`error:Os dados da planilha não correspondem ao mês selecionado.\n\nMês selecionado: ${mes}/${ano}\nDados encontrados: ${found}\n\nVerifique o arquivo e tente novamente.`]);
            return;
        }

        showLoadingOverlay('Preparando importação...');
        const uniqueMap = new Map();
        issues.forEach(i => uniqueMap.set(i.chave, i));
        const finalIssues = Array.from(uniqueMap.values());

        importPendingIssues = finalIssues;
        importPendingMonth = mes;
        importPendingAno = ano;

        hideLoadingOverlay(0);
        if (myToken !== importRequestToken) return;
        renderImportStatus([
            'ok:Estrutura válida',
            'ok:Datas válidas',
            `ok:Todos os registros pertencem a ${mes}/${ano}`,
            'ok:Mês disponível para importação'
        ]);
        renderImportPreview(finalIssues, sourceLabel, mes, ano);
        if (importBtn) importBtn.disabled = false;
    }

    function confirmImportMonth() {
        if (!importPendingIssues || !importPendingIssues.length || !importPendingMonth || !importPendingAno) return;
        const mes = importPendingMonth;
        const ano = importPendingAno;
        const key = buildMonthKey(mes, ano);

        // Desativa "Carregar selecionados" durante a importação para evitar que o usuário
        // clique nele enquanto o mês está sendo salvo na biblioteca.
        const btnLoadSelected = document.getElementById('btnLoadSelected');
        if (btnLoadSelected) btnLoadSelected.disabled = true;

        if (getSavedMonths()[key]) {
            resetImportForm();
            renderImportStatus([`error:Este mês já está cadastrado.\n\n${mes}/${ano} já está disponível no sistema e não pode ser importado novamente.`]);
            refreshImportAvailability();
            return;
        }

        const { resolvedTypes, criticalPriorities, activeSectors } = computeImportAggregates(importPendingIssues);
        const { dataInicio, dataFim } = computeImportPeriod(mes, ano);

        try {
            saveMonth(key, {
                mes, ano,
                dataInicio, dataFim,
                source: 'Importado manualmente',
                savedAt: new Date().toLocaleString('pt-BR'),
                issues: importPendingIssues,
                resolvedTypes,
                criticalPriorities,
                activeSectors
            });
        } catch (err) {
            renderImportStatus(['error:Não foi possível salvar os dados localmente.\n\nVerifique o espaço disponível no navegador e tente novamente.']);
            return;
        }

        const count = importPendingIssues.length;
        resetImportForm();
        // Limpa a seleção de meses e mantém "Carregar" desativado após a importação,
        // evitando que o usuário confunda o mês recém-importado com uma seleção antiga.
        if (typeof selectedMonthKeys !== 'undefined') selectedMonthKeys.clear();
        renderSavedMonths();
        refreshImportAvailability();
        renderImportStatus([`ok:Mês importado com sucesso! ${mes}/${ano} foi adicionado à biblioteca (${count} chamados).`]);
    }

    function resetImportForm() {
        importPendingIssues = null;
        importPendingMonth = null;
        importPendingAno = null;
        const fileInput = document.getElementById('importFile');
        if (fileInput) fileInput.value = '';
        const label = document.getElementById('importFileLabel');
        if (label) label.textContent = 'Selecionar arquivo';
        const fileInputJson = document.getElementById('importFileJson');
        if (fileInputJson) fileInputJson.value = '';
        const labelJson = document.getElementById('importFileJsonLabel');
        if (labelJson) labelJson.textContent = 'Selecionar arquivo';
        clearTimeout(importJsonTextTimer);
        const jsonTextarea = document.getElementById('importJsonText');
        if (jsonTextarea) jsonTextarea.value = '';
        const previewEl = document.getElementById('importPreview');
        if (previewEl) previewEl.innerHTML = '';
        const btn = document.getElementById('btnImportMonth');
        if (btn) btn.disabled = true;
        const actionsEl = document.getElementById('importActions');
        if (actionsEl) actionsEl.classList.remove('visible');
    }

    function clearImportForm() {
        resetImportForm();
        renderImportStatus([]);
    }

    // -------------------- Remoção de meses importados --------------------
    let pendingDeleteMonthKey = null;

    function openDeleteMonthConfirmModal(key) {
        const saved = getSavedMonths();
        const entry = saved[key];
        if (!entry) return;
        if (entry.source !== 'Importado manualmente') return; // meses originais nunca são removidos por aqui

        pendingDeleteMonthKey = key;
        const nameEl = document.getElementById('deleteMonthConfirmName');
        if (nameEl) nameEl.textContent = `${entry.mes}/${entry.ano}`;

        const modal = document.getElementById('deleteMonthConfirmModal');
        if (modal) modal.classList.add('open');
    }

    function closeDeleteMonthConfirmModal() {
        const modal = document.getElementById('deleteMonthConfirmModal');
        if (modal) modal.classList.remove('open');
        pendingDeleteMonthKey = null;
    }

    function confirmDeleteMonth() {
        const key = pendingDeleteMonthKey;
        if (!key) return;
        const btn = document.getElementById('deleteMonthConfirmBtn');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Excluindo...';
        }

        deleteMonth(key);
        if (typeof selectedMonthKeys !== 'undefined') selectedMonthKeys.delete(key);
        renderSavedMonths();
        refreshImportAvailability();
        closeDeleteMonthConfirmModal();

        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-trash"></i> Excluir mês';
        }
    }

    function deleteImportedMonth(key) {
        openDeleteMonthConfirmModal(key);
    }

    document.getElementById('deleteMonthConfirmBtn')?.addEventListener('click', confirmDeleteMonth);

    // -------------------- Renderização (usa textContent para conteúdo vindo do arquivo/usuário) --------------------
    function renderImportStatus(lines) {
        const statusEl = document.getElementById('importStatus');
        if (!statusEl) return;
        statusEl.innerHTML = '';
        lines.forEach(line => {
            const sepIdx = line.indexOf(':');
            const kind = line.slice(0, sepIdx);
            const text = line.slice(sepIdx + 1);
            const div = document.createElement('div');
            div.className = `import-status-line import-status-${kind}`;
            const icon = document.createElement('i');
            icon.className = kind === 'ok' ? 'fas fa-check-circle' : 'fas fa-exclamation-circle';
            const span = document.createElement('span');
            span.textContent = text;
            div.appendChild(icon);
            div.appendChild(span);
            statusEl.appendChild(div);
        });
    }

    function renderImportPreview(issues, fileName, mes, ano) {
        const previewEl = document.getElementById('importPreview');
        if (!previewEl) return;
        previewEl.innerHTML = '';

        const info = document.createElement('div');
        info.className = 'import-preview-info';
        [['Mês', `${mes}/${ano}`], ['Origem', fileName], ['Chamados encontrados', String(issues.length)]].forEach(([label, value]) => {
            const row = document.createElement('div');
            row.className = 'import-preview-info-row';
            const l = document.createElement('span'); l.className = 'import-preview-label'; l.textContent = label + ':';
            const v = document.createElement('span'); v.className = 'import-preview-value'; v.textContent = value;
            row.appendChild(l); row.appendChild(v);
            info.appendChild(row);
        });
        previewEl.appendChild(info);

        const wrap = document.createElement('div');
        wrap.className = 'import-preview-table-wrap';
        const table = document.createElement('table');
        table.className = 'import-preview-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        ['Chave', 'Resumo', 'Setor', 'Prioridade'].forEach(h => {
            const th = document.createElement('th');
            th.textContent = h;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        issues.slice(0, 5).forEach(i => {
            const tr = document.createElement('tr');
            [i.chave, i.resumo, i.setor, i.prioridade].forEach(val => {
                const td = document.createElement('td');
                td.textContent = val;
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        previewEl.appendChild(wrap);

        if (issues.length > 5) {
            const more = document.createElement('div');
            more.className = 'import-preview-more';
            more.textContent = `+ ${issues.length - 5} outros chamados`;
            previewEl.appendChild(more);
        }
    }
