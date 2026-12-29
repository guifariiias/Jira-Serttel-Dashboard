let monthCache = {};
let monthActor = null;
let dashboardRole = 'none';
let monthQueue;
let syncRun = Promise.resolve();

function canEditMonths() {
    return dashboardRole === 'editor' && !!monthActor && currentAuthUser?.id === monthActor;
}

function rowToMonthEntry(row) {
    return {
        mes: row.mes, ano: row.ano, revision: row.revision,
        dataInicio: row.data_inicio, dataFim: row.data_fim,
        source: row.source, savedAt: row.saved_at, issues: row.issues,
        resolvedTypes: row.resolved_types, criticalPriorities: row.critical_priorities,
        activeSectors: row.active_sectors
    };
}

function monthEntryToRow(entry) {
    return entry && {
        mes: entry.mes, ano: String(entry.ano), data_inicio: entry.dataInicio || '',
        data_fim: entry.dataFim || '', source: entry.source || '', saved_at: entry.savedAt || '',
        issues: entry.issues, resolved_types: entry.resolvedTypes || [],
        critical_priorities: entry.criticalPriorities || [], active_sectors: entry.activeSectors || []
    };
}

function queueDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('serttel-months-' + monthActor, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('pending', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function pendingMonths(action, value) {
    return new Promise((resolve, reject) => {
        const tx = monthQueue.transaction('pending', action === 'getAll' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('pending');
        const request = action === 'getAll' ? store.getAll() : store[action](value);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
    });
}

function monthNotice(message, item) {
    let panel = document.getElementById('monthSyncNotice');
    if (!panel) {
        panel = document.createElement('aside');
        panel.id = 'monthSyncNotice';
        panel.setAttribute('role', 'status');
        document.body.append(panel);
    }
    panel.hidden = !message;
    panel.textContent = message;
    if (!message) return;
    function button(text, action) {
        const btn = document.createElement('button');
        btn.className = 'btn-cancel';
        btn.type = 'button';
        btn.textContent = text;
        btn.addEventListener('click', action);
        panel.append(btn);
    }
    button('Atualizar', () => location.reload());
    if (item && canEditMonths()) {
        button('Baixar rascunho', () => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([JSON.stringify(item.changes)], {type:'application/json'}));
            link.download = 'rascunho-' + item.id + '.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        });
        button('Descartar pendência', async () => {
            if (!confirm('Descartar somente este rascunho local e manter a versão do servidor?')) return;
            await pendingMonths('delete', item.id);
            location.reload();
        });
    }
}

function serializeMonths(action) {
    const run = syncRun.then(action);
    syncRun = run.catch(() => {});
    return run;
}

async function sendMonthItem(item) {
    if (!canEditMonths() || item.actor !== monthActor) throw new Error('Acesso negado.');
    const { data, error } = await getSupabaseClient().rpc('dashboard_save_v1', {
        p_actor: item.actor, p_mutation: item.id, p_changes: item.changes
    });
    if (error) throw error;
    await pendingMonths('delete', item.id);
    return data;
}

async function flushMonthQueue() {
    if (!canEditMonths()) return;
    for (const item of await pendingMonths('getAll')) {
        try {
            await sendMonthItem(item);
            monthNotice('Alteração sincronizada. Atualize a página para ver os dados mais recentes.');
        } catch (error) {
            const conflict = error.code === 'PT409';
            monthNotice(conflict ? 'O mês mudou no servidor. Seu rascunho foi preservado para revisão.' :
                'Há uma alteração pendente neste navegador. Tente novamente quando a conexão voltar.', item);
        }
    }
}

function saveMonthBatch(updates, baseline = monthCache) {
    const changes = Object.entries(updates).map(([key, entry]) => ({
        key, expected: baseline[key]?.revision || null, row: monthEntryToRow(entry)
    }));
    const item = { id: crypto.randomUUID(), actor: monthActor, changes };
    return serializeMonths(async () => {
        if (!canEditMonths() || !monthQueue) throw new Error('Edição indisponível.');
        const pending = await pendingMonths('getAll');
        const blocked = pending.find(p => p.changes.some(c => Object.hasOwn(updates, c.key)));
        if (blocked) {
            monthNotice('Resolva a pendência anterior deste mês antes de salvar.', blocked);
            throw new Error('Já existe uma pendência para esse mês.');
        }
        await pendingMonths('add', item);
        try {
            const revisions = await sendMonthItem(item);
            for (const {key, row} of changes) {
                if (row) monthCache[key] = rowToMonthEntry({...row, revision: revisions[key]});
                else delete monthCache[key];
            }
            return true;
        } catch (error) {
            monthNotice(error.code === 'PT409' ? 'Conflito de edição. O servidor foi preservado. Revise o rascunho.' :
                'Alteração pendente neste navegador. A sincronização será repetida ao reconectar.', item);
            return false;
        }
    });
}

async function initSupabaseSync(onChange) {
    const client = getSupabaseClient();
    const session = await client.auth.getSession();
    monthActor = session.data.session?.user.id;
    if (!monthActor) throw new Error('Sessão indisponível.');
    const access = await client.rpc('dashboard_access_v1');
    if (access.error || !['editor','viewer'].includes(access.data)) throw new Error('Sem acesso ao dashboard.');
    dashboardRole = access.data;
    if (canEditMonths()) {
        try {
            monthQueue = await queueDatabase();
            await serializeMonths(flushMonthQueue);
        } catch {
            dashboardRole = 'viewer';
            monthNotice('Armazenamento local indisponível. Aberto somente para consulta.');
        }
    }
    const section = document.querySelector('.import-month-section');
    if (section) section.hidden = !canEditMonths();
    const { data, error } = await client.from('saved_months').select('*');
    if (error || currentAuthUser?.id !== monthActor) throw new Error('Não foi possível carregar os meses.');
    monthCache = Object.fromEntries(data.map(row => [row.month_key, rowToMonthEntry(row)]));
    window.addEventListener('online', () => serializeMonths(flushMonthQueue));
    client.channel('dashboard-months-v1').on('postgres_changes',
        {event:'*', schema:'public', table:'saved_months'}, event => {
            serializeMonths(async () => {
                const key = event.new?.month_key || event.old?.month_key;
                if (!key || currentAuthUser?.id !== monthActor) return;
                const result = await client.from('saved_months').select('*').eq('month_key',key).maybeSingle();
                if (result.error || currentAuthUser?.id !== monthActor) return;
                if (result.data?.revision === monthCache[key]?.revision) return;
                if (result.data) monthCache[key] = rowToMonthEntry(result.data);
                else delete monthCache[key];
                onChange(key);
            });
        }).subscribe();
}
