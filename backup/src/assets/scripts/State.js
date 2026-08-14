// State.js — variáveis de estado global compartilhadas entre os demais módulos

    let allIssues = [];
    let selectedMonthKeys = new Set();
    let activeSectors = new Map();
    let isMergedView = false;
    let config = {
        mes: '',
        ano: '2026',
        dataInicio: '',
        dataFim: '',
        resolvedTypes: new Set(),
        criticalPriorities: new Set(['Crítica','Gravíssima'])
    };

    // Instâncias de gráficos e constantes de exibição
    let setorChart, relatorChart, resolChart, prioridadeChart, timelineChart, setorTimelineChart;
    const diasSemanaLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const priorityColors = { 'Gravíssima': '#d8564c', 'Crítica': '#e6903a', 'Alta': '#3f7fb6', 'Média': '#7c63b0', 'Baixa': '#2fa066' };
    const priorityOrder = ['Gravíssima', 'Crítica', 'Alta', 'Média', 'Baixa'];

    // Cor de cada setor é fixada pelo NOME (ordem alfabética), não pela posição/contagem no
    // momento — assim a cor não muda quando o usuário aplica filtros, só quando o conjunto de
    // meses carregados muda (novos setores podem aparecer/desaparecer).
    const setorColorPalette = ['#0d5533','#2fa066','#3f7fb6','#e6903a','#d8564c','#7c63b0','#f4c542','#89a7b1','#d9738a','#9b9b7a','#4a8c8c','#c46d5e','#5b8c3e','#b0559c','#4477aa','#aa6c39','#3f8f7a','#8c5e4a','#6b7fd7','#c9a227'];
    function corDaPaletaSetor(idx) {
        if (idx < setorColorPalette.length) return setorColorPalette[idx];
        const hue = (idx * 137.508) % 360; // ângulo áureo — cores adicionais sempre distintas
        return `hsl(${hue.toFixed(0)}, 55%, 45%)`;
    }
    let setorColorMap = new Map();
    function buildSetorColorMap() {
        const unique = [...new Set(allIssues.map(i => i.setor && i.setor.trim() !== '' ? i.setor : 'Não informado'))]
            .sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const novoMapa = new Map();
        unique.forEach((setor, idx) => novoMapa.set(setor, corDaPaletaSetor(idx)));
        setorColorMap = novoMapa;
    }

    let loadingOverlayTimer = null;

    // Estado da tabela (paginação e ordenação)
    let currentRows = [];
    let currentPage = 1;
    let pageSize = 25;
    let sortColumn = 'criado';
    let sortDirection = 'desc';

    // Controle de acesso (senha / bloqueio temporário do dashboard)
    const ACCESS_TS_KEY = 'dashboard_access_timestamp';
    const ACCESS_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
    const ACCESS_PASSWORD_HASH = '28145e68e16f96a42273a163695e91ec6e77af650f03587567620196839162e8';
