const SAVED_MONTHS_TABLE = 'saved_months';

let supabaseRealtimeChannel = null;
let supabaseSyncReady = false;

// -------------------- Conversão linha <-> objeto de mês --------------------
function rowToMonthEntry(row) {
    return {
        mes: row.mes,
        ano: row.ano,
        dataInicio: row.data_inicio || '',
        dataFim: row.data_fim || '',
        source: row.source || '',
        savedAt: row.saved_at || '',
        issues: row.issues || [],
        resolvedTypes: row.resolved_types || [],
        criticalPriorities: row.critical_priorities || [],
        activeSectors: row.active_sectors || []
    };
}

function monthEntryToRow(key, entry) {
    return {
        month_key: key,
        mes: entry.mes,
        ano: String(entry.ano),
        data_inicio: entry.dataInicio || '',
        data_fim: entry.dataFim || '',
        source: entry.source || '',
        saved_at: entry.savedAt || new Date().toLocaleString('pt-BR'),
        issues: entry.issues || [],
        resolved_types: entry.resolvedTypes || [],
        critical_priorities: entry.criticalPriorities || [],
        active_sectors: entry.activeSectors || []
    };
}

// -------------------- Leitura/escrita no Supabase --------------------
async function fetchAllMonthsFromSupabase() {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.from(SAVED_MONTHS_TABLE).select('*');
    if (error) { console.error('Supabase: erro ao carregar meses.', error); return null; }
    const map = {};
    (data || []).forEach(row => { map[row.month_key] = rowToMonthEntry(row); });
    return map;
}

async function upsertMonthToSupabase(key, entry) {
    const client = getSupabaseClient();
    if (!client) return true; // sem Supabase configurado: só localStorage, nada a sincronizar
    const { error } = await client
        .from(SAVED_MONTHS_TABLE)
        .upsert(monthEntryToRow(key, entry), { onConflict: 'month_key' });
    if (error) { console.error(`Supabase: erro ao salvar o mês "${key}".`, error); return false; }
    return true;
}

async function deleteMonthFromSupabase(key) {
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.from(SAVED_MONTHS_TABLE).delete().eq('month_key', key);
    if (error) console.error(`Supabase: erro ao excluir o mês "${key}".`, error);
}

// -------------------- Realtime --------------------
// Escuta INSERT/UPDATE/DELETE feitos por qualquer usuário (outra aba, outro computador)
// e atualiza o cache local (localStorage) automaticamente, chamando onRemoteChange()
// para que a tela (modal "Meses salvos", dashboard, etc.) possa se atualizar se preciso.
function subscribeToMonthsRealtime(onRemoteChange) {
    const client = getSupabaseClient();
    if (!client) return;
    if (supabaseRealtimeChannel) client.removeChannel(supabaseRealtimeChannel);

    supabaseRealtimeChannel = client
        .channel('saved_months_realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: SAVED_MONTHS_TABLE }, (payload) => {
            const saved = getSavedMonths();
            if (payload.eventType === 'DELETE') {
                const key = payload.old && payload.old.month_key;
                if (key) delete saved[key];
            } else {
                const row = payload.new;
                if (row && row.month_key) saved[row.month_key] = rowToMonthEntry(row);
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            if (typeof onRemoteChange === 'function') onRemoteChange();
        })
        .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
                console.log('[Supabase] Realtime conectado em', SAVED_MONTHS_TABLE);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                console.warn('[Supabase] Realtime com problema. Status:', status);
            }
        });
}

// -------------------- Ponto de entrada (chamado em app.js) --------------------
// 1. Busca todos os meses já salvos no Supabase e substitui o cache local por eles
//    (o Supabase passa a ser a fonte da verdade; localStorage vira apenas um cache/leitura
//    síncrona usada pelo resto do dashboard).
// 2. Liga a assinatura em tempo real para refletir mudanças feitas por outros usuários.
// Se o Supabase não estiver configurado (URL/chave ainda com o placeholder), o dashboard
// continua funcionando normalmente apenas com localStorage, sem sincronização entre usuários.
async function initSupabaseSync(onRemoteChange) {
    if (!isSupabaseConfigured()) {
        console.warn('[Supabase] Não configurado. Rodando apenas com localStorage, sem tempo real.');
        return false;
    }
    try {
        const remoteMonths = await fetchAllMonthsFromSupabase();
        if (remoteMonths) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteMonths));
        }
        subscribeToMonthsRealtime(onRemoteChange);
        supabaseSyncReady = true;
        return true;
    } catch (err) {
        console.error('[Supabase] Falha ao inicializar a sincronização.', err);
        return false;
    }
}