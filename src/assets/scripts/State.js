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
