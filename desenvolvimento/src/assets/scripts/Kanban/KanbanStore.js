// KanbanStore.js — camada de dados do Quadro Kanban sobre o Supabase.
//
// • Tabelas: kanban_columns, kanban_tasks, kanban_tags, kanban_task_tags (ver supabase/kanban_schema.sql).
// • Estado em memória (`data`) = espelho do banco. Cada operação atualiza a memória primeiro
//   (interface instantânea) e depois grava no Supabase; se a gravação falhar, o estado é
//   recarregado do banco e o erro é repassado para a interface mostrar um aviso.
// • Tempo real: qualquer mudança nas 4 tabelas (feita por outra pessoa/aba) dispara um
//   recarregamento com debounce; a interface só é redesenhada se algo realmente mudou.
//
// Depende de: Supabase.js (getSupabaseClient) e da sessão do Supabase Auth (as políticas de RLS
// só liberam o papel `authenticated`).

const KanbanStore = (function () {
    'use strict';

    const T = { columns: 'kanban_columns', tags: 'kanban_tags', tasks: 'kanban_tasks', taskTags: 'kanban_task_tags' };
    const COMMENT_TABLE = 'kanban_comments';
    const COMMENT_IMAGE_TABLE = 'kanban_comment_images';
    const IMAGE_BUCKET = 'kanban-comment-images';
    const MAX_COMMENT_LENGTH = 2000;
    const MAX_COMMENT_IMAGE_SIZE = 5 * 1024 * 1024;
    const MAX_COMMENT_IMAGES = 5;
    const KEY_PREFIX = 'TOTSVC-';
    const DEFAULT_TAG_COLOR = '#6B7280';

    /** @type {{columns: KanbanColumnDef[], tags: KanbanTag[], tasks: KanbanTask[]}} */
    const data = { columns: [], tags: [], tasks: [] };

    let channel = null;
    let refetchTimer = null;
    let onRemoteChange = null;
    let snapshot = '';

    // -------------------- Utilidades --------------------
    function client() {
        const c = getSupabaseClient();
        if (!c) throw new Error('Supabase não configurado.');
        return c;
    }

    async function run(request, message) {
        const { data: result, error } = await request;
        if (error) {
            console.error('[Kanban] ' + message, error);
            throw new Error(message);
        }
        return result;
    }

    async function removeImages(c, paths, message) {
        for (let i = 0; i < paths.length; i += 100) {
            await run(c.storage.from(IMAGE_BUCKET).remove(paths.slice(i, i + 100)), message);
        }
    }

    function safeColor(value) {
        return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : DEFAULT_TAG_COLOR;
    }

    function byPosition(a, b) { return (a.position - b.position) || 0; }

    function commit() { snapshot = JSON.stringify(data); }

    /** Em caso de erro de gravação: volta ao que está no banco e repassa o erro. */
    async function guarded(fn) {
        try { return await fn(); }
        catch (err) {
            try { await load(); } catch (e) { /* mantém o estado atual */ }
            throw err;
        }
    }

    // -------------------- Conversão linha <-> objeto --------------------
    function rowToColumn(r) { return { id: r.id, title: r.title, position: r.position || 0 }; }
    function rowToTag(r) { return { id: r.id, name: r.name, color: safeColor(r.color) }; }
    function rowToTask(r) {
        return {
            id: r.id,
            key: r.task_key,
            summary: r.title,
            description: r.description || '',
            columnId: r.column_id,
            sector: r.sector,
            priority: r.priority || 'Média',
            assignee: r.assignee_name || '',
            assigneeAvatar: r.assignee_avatar || '',
            comments: r.comments_count || 0,
            attachments: r.attachments_count || 0,
            isArchived: !!r.is_archived,
            position: r.position || 0,
            tagIds: (r.kanban_task_tags || []).map(x => x.tag_id)
        };
    }

    const TASK_FIELD_TO_COLUMN = {
        summary: 'title', description: 'description', columnId: 'column_id', sector: 'sector',
        priority: 'priority', assignee: 'assignee_name', assigneeAvatar: 'assignee_avatar',
        comments: 'comments_count', attachments: 'attachments_count', isArchived: 'is_archived', position: 'position'
    };

    // -------------------- Carregamento --------------------
    async function load() {
        const c = client();
        const [cols, tags, tasks] = await Promise.all([
            run(c.from(T.columns).select('*').order('position'), 'Não foi possível carregar as colunas.'),
            run(c.from(T.tags).select('*').order('created_at'), 'Não foi possível carregar as tags.'),
            run(c.from(T.tasks).select('*, kanban_task_tags(tag_id)').order('position'), 'Não foi possível carregar as tarefas.')
        ]);
        data.columns = cols.map(rowToColumn).sort(byPosition);
        data.tags = tags.map(rowToTag);
        data.tasks = tasks.map(rowToTask);
        commit();
    }

    // -------------------- Tempo real --------------------
    function scheduleRefetch() {
        clearTimeout(refetchTimer);
        refetchTimer = setTimeout(async () => {
            const before = snapshot;
            try { await load(); } catch (e) { console.warn('[Kanban] Falha ao atualizar em tempo real.', e); return; }
            if (snapshot !== before && typeof onRemoteChange === 'function') onRemoteChange();
        }, 300);
    }

    function subscribe() {
        const c = client();
        if (channel) c.removeChannel(channel);
        channel = c.channel('kanban_realtime');
        Object.values(T).forEach(table => {
            channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefetch);
        });
        channel.subscribe(status => {
            if (status === 'SUBSCRIBED') console.log('[Supabase] Realtime conectado no Kanban.');
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.warn('[Supabase] Realtime do Kanban com problema:', status);
        });
    }

    /** Carrega tudo e liga o tempo real. `onChange` é chamado quando OUTRA pessoa altera algo. */
    async function init(onChange) {
        onRemoteChange = onChange;
        await load();
        subscribe();
    }

    // -------------------- Leitura --------------------
    function getData() { return data; }
    function findTask(id) { return data.tasks.find(t => t.id === id); }
    function findColumn(id) { return data.columns.find(c => c.id === id); }
    function findTag(id) { return data.tags.find(t => t.id === id); }
    /** Tarefas ativas (não arquivadas) de uma coluna, na ordem de exibição. */
    function activeTasks(columnId) {
        return data.tasks.filter(t => t.columnId === columnId && !t.isArchived).sort(byPosition);
    }
    function archivedTasks() { return data.tasks.filter(t => t.isArchived); }

    // -------------------- Comentários --------------------
    async function imageType(file) {
        if (!file || file.size < 1 || file.size > MAX_COMMENT_IMAGE_SIZE) {
            throw new Error('Cada imagem deve ter até 5 MB.');
        }
        const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        let type = '';
        let extension = '';
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47
            && bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
            type = 'image/png'; extension = 'png';
        } else if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
            type = 'image/jpeg'; extension = 'jpg';
        } else if (String.fromCharCode(...bytes.slice(0, 6)) === 'GIF87a'
            || String.fromCharCode(...bytes.slice(0, 6)) === 'GIF89a') {
            type = 'image/gif'; extension = 'gif';
        } else if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
            && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') {
            type = 'image/webp'; extension = 'webp';
        }
        if (!type || (file.type && file.type.toLowerCase() !== type)) {
            throw new Error('Formato de imagem inválido. Use JPEG, PNG, GIF ou WebP.');
        }
        return { type, extension };
    }

    async function listComments(taskId) {
        const c = client();
        const comments = await run(
            c.from(COMMENT_TABLE).select('id, author_name, content, created_at')
                .eq('task_id', taskId).order('created_at', { ascending: true }),
            'Não foi possível carregar os comentários.'
        );
        if (!comments.length) return [];

        const images = await run(
            c.from(COMMENT_IMAGE_TABLE).select('id, comment_id, storage_path, mime_type')
                .in('comment_id', comments.map(comment => comment.id)).order('created_at'),
            'Não foi possível carregar as imagens dos comentários.'
        );
        const signedImages = await Promise.all(images.map(async image => {
            const result = await run(
                c.storage.from(IMAGE_BUCKET).createSignedUrl(image.storage_path, 3600),
                'Não foi possível visualizar uma imagem do comentário.'
            );
            return { id: image.id, commentId: image.comment_id, url: result.signedUrl, mimeType: image.mime_type };
        }));
        return comments.map(comment => ({
            ...comment,
            images: signedImages.filter(image => image.commentId === comment.id)
        }));
    }

    async function createComment(taskId, content, files, authorName) {
        if (!findTask(taskId)) throw new Error('A tarefa não está mais disponível.');
        const text = String(content || '').trim();
        if (!text || text.length > MAX_COMMENT_LENGTH) {
            throw new Error('O comentário deve conter de 1 a 2.000 caracteres.');
        }
        const selectedFiles = Array.from(files || []);
        if (selectedFiles.length > MAX_COMMENT_IMAGES) {
            throw new Error(`Anexe no máximo ${MAX_COMMENT_IMAGES} imagens por comentário.`);
        }
        const validatedFiles = await Promise.all(selectedFiles.map(async file => ({
            file,
            ...await imageType(file)
        })));
        if (!window.crypto || typeof window.crypto.randomUUID !== 'function') {
            throw new Error('Este navegador não permite gerar identificadores seguros para as imagens.');
        }

        const c = client();
        const comment = await run(
            c.from(COMMENT_TABLE).insert({
                task_id: taskId,
                author_name: String(authorName || '').trim().slice(0, 120) || 'Usuário',
                content: text
            }).select('id, author_name, content, created_at').single(),
            'Não foi possível salvar o comentário.'
        );
        const uploadedPaths = [];
        try {
            const imageRows = [];
            for (const item of validatedFiles) {
                const path = `${taskId}/${comment.id}/${window.crypto.randomUUID()}.${item.extension}`;
                await run(
                    c.storage.from(IMAGE_BUCKET).upload(path, item.file, { contentType: item.type, upsert: false }),
                    'Não foi possível enviar uma imagem do comentário.'
                );
                uploadedPaths.push(path);
                imageRows.push({
                    comment_id: comment.id,
                    storage_path: path,
                    mime_type: item.type,
                    byte_size: item.file.size
                });
            }
            if (imageRows.length) {
                await run(c.from(COMMENT_IMAGE_TABLE).insert(imageRows), 'Não foi possível salvar as imagens do comentário.');
            }
        } catch (error) {
            const cleanupErrors = [];
            try {
                await run(c.from(COMMENT_TABLE).delete().eq('id', comment.id), 'Não foi possível cancelar o comentário incompleto.');
            } catch (cleanupError) { cleanupErrors.push(cleanupError); }
            if (uploadedPaths.length) {
                try {
                    await removeImages(c, uploadedPaths, 'Não foi possível remover imagens enviadas parcialmente.');
                } catch (cleanupError) { cleanupErrors.push(cleanupError); }
            }
            cleanupErrors.forEach(cleanupError => console.error('[Kanban] Falha na limpeza do comentário incompleto.', cleanupError));
            throw error;
        }

        const task = findTask(taskId);
        if (task) { task.comments += 1; commit(); }
        return comment;
    }

    // -------------------- Colunas --------------------
    async function createColumn(title) {
        const position = data.columns.length ? Math.max(...data.columns.map(c => c.position)) + 1 : 0;
        const row = await run(client().from(T.columns).insert({ title, position }).select().single(), 'Não foi possível criar a coluna.');
        const col = rowToColumn(row);
        data.columns.push(col);
        commit();
        return col;
    }

    async function renameColumn(id, title) {
        const col = findColumn(id);
        if (!col) return;
        col.title = title;
        commit();
        await guarded(() => run(client().from(T.columns).update({ title }).eq('id', id), 'Não foi possível renomear a coluna.'));
    }

    async function reorderColumns(ids) {
        ids.forEach((id, i) => { const c = findColumn(id); if (c) c.position = i; });
        data.columns.sort(byPosition);
        commit();
        await guarded(() => run(client().rpc('kanban_reorder_columns', { ids }), 'Não foi possível reordenar as colunas.'));
    }

    /**
     * Remove a coluna. Se `moveToId` for informado, as tarefas dela (inclusive arquivadas) vão
     * para o fim dessa coluna; sem ele, o banco apaga as tarefas junto (ON DELETE CASCADE).
     */
    async function deleteColumn(id, moveToId) {
        await guarded(async () => {
            if (moveToId) {
                const moving = data.tasks.filter(t => t.columnId === id);
                const base = activeTasks(moveToId).length;
                const items = moving.map((t, i) => ({ id: t.id, column_id: moveToId, position: base + i }));
                moving.forEach((t, i) => { t.columnId = moveToId; t.position = base + i; });
                if (items.length) await run(client().rpc('kanban_move_tasks', { items }), 'Não foi possível mover as tarefas da coluna.');
            }
            await run(client().from(T.columns).delete().eq('id', id), 'Não foi possível excluir a coluna.');
            data.tasks = data.tasks.filter(t => t.columnId !== id);
            data.columns = data.columns.filter(c => c.id !== id);
            data.columns.forEach((c, i) => { c.position = i; });
            commit();
            if (data.columns.length) {
                await run(client().rpc('kanban_reorder_columns', { ids: data.columns.map(c => c.id) }), 'Não foi possível reordenar as colunas.');
            }
        });
    }

    // -------------------- Tarefas --------------------
    function nextKeyNumber() {
        return data.tasks.reduce((acc, t) => {
            const m = /(\d+)$/.exec(t.key);
            return m ? Math.max(acc, parseInt(m[1], 10)) : acc;
        }, 1000) + 1;
    }

    /**
     * Cria a tarefa no topo da coluna. A chave (TOTSVC-N) é gerada aqui; se outra pessoa criar
     * uma tarefa ao mesmo tempo (índice único em task_key), tenta a próxima chave.
     */
    async function createTask(fields) {
        const top = activeTasks(fields.columnId)[0];
        const position = top ? top.position - 1 : 0;
        let keyNumber = nextKeyNumber();
        let row = null;
        for (let attempt = 0; attempt < 5 && !row; attempt++, keyNumber++) {
            const { data: inserted, error } = await client().from(T.tasks).insert({
                task_key: KEY_PREFIX + keyNumber,
                title: fields.summary,
                description: fields.description || null,
                column_id: fields.columnId,
                sector: fields.sector,
                priority: fields.priority,
                assignee_name: fields.assignee || null,
                comments_count: 0,
                attachments_count: 0,
                is_archived: false,
                position
            }).select('*, kanban_task_tags(tag_id)').single();
            if (!error) { row = inserted; break; }
            if (error.code !== '23505') { console.error('[Kanban] Criar tarefa', error); throw new Error('Não foi possível criar a tarefa.'); }
        }
        if (!row) throw new Error('Não foi possível gerar uma chave única para a tarefa. Tente novamente.');

        const task = rowToTask(row);
        data.tasks.push(task);
        commit();
        if (fields.tagIds && fields.tagIds.length) await setTaskTags(task.id, fields.tagIds);
        return task;
    }

    /** `patch` usa os nomes do objeto (summary, priority, columnId, tagIds...). */
    async function updateTask(id, patch) {
        const task = findTask(id);
        if (!task) return;
        const row = {};
        Object.keys(patch).forEach(k => {
            if (k === 'tagIds' || !(k in TASK_FIELD_TO_COLUMN)) return;
            task[k] = patch[k];
            row[TASK_FIELD_TO_COLUMN[k]] = (k === 'assignee' || k === 'assigneeAvatar' || k === 'description') ? (patch[k] || null) : patch[k];
        });
        commit();
        await guarded(async () => {
            if (Object.keys(row).length) await run(client().from(T.tasks).update(row).eq('id', id), 'Não foi possível salvar a tarefa.');
            if (patch.tagIds) await setTaskTags(id, patch.tagIds);
        });
    }

    async function setTaskTags(taskId, tagIds) {
        const task = findTask(taskId);
        if (!task) return;
        const valid = tagIds.filter(id => findTag(id));
        const remove = task.tagIds.filter(id => !valid.includes(id));
        const add = valid.filter(id => !task.tagIds.includes(id));
        task.tagIds = valid;
        commit();
        await guarded(async () => {
            const c = client();
            if (remove.length) await run(c.from(T.taskTags).delete().eq('task_id', taskId).in('tag_id', remove), 'Não foi possível atualizar as tags.');
            if (add.length) await run(c.from(T.taskTags).insert(add.map(tag_id => ({ task_id: taskId, tag_id }))), 'Não foi possível atualizar as tags.');
        });
    }

    /**
     * Move a tarefa para `columnId`, logo antes de `nextId` (ou logo depois de `prevId`).
     * Reordena (0..n-1) a coluna de destino e a de origem de uma vez, via RPC.
     */
    async function moveTask(taskId, columnId, nextId, prevId) {
        const task = findTask(taskId);
        if (!task) return;
        const fromColumn = task.columnId;
        const dest = activeTasks(columnId).filter(t => t.id !== taskId);
        let index = dest.length;
        if (nextId) { const i = dest.findIndex(t => t.id === nextId); if (i >= 0) index = i; }
        else if (prevId) { const i = dest.findIndex(t => t.id === prevId); if (i >= 0) index = i + 1; }
        dest.splice(index, 0, task);

        const items = [];
        dest.forEach((t, i) => {
            if (t.columnId !== columnId || t.position !== i) {
                t.columnId = columnId; t.position = i;
                items.push({ id: t.id, column_id: columnId, position: i });
            }
        });
        if (fromColumn !== columnId) {
            activeTasks(fromColumn).forEach((t, i) => {
                if (t.position !== i) { t.position = i; items.push({ id: t.id, column_id: fromColumn, position: i }); }
            });
        }
        commit();
        if (items.length) await guarded(() => run(client().rpc('kanban_move_tasks', { items }), 'Não foi possível mover a tarefa.'));
    }

    async function archiveTask(id) {
        await updateTask(id, { isArchived: true });
    }

    async function deleteTask(id) {
        const task = findTask(id);
        if (!task) return;
        await guarded(async () => {
            const comments = await run(
                client().from(COMMENT_TABLE).select('id').eq('task_id', id),
                'Não foi possível preparar a exclusão da tarefa.'
            );
            let paths = [];
            if (comments.length) {
                const images = await run(
                    client().from(COMMENT_IMAGE_TABLE).select('storage_path')
                        .in('comment_id', comments.map(comment => comment.id)),
                    'Não foi possível preparar a exclusão das imagens da tarefa.'
                );
                paths = images.map(image => image.storage_path);
            }
            await run(client().from(T.tasks).delete().eq('id', id), 'Não foi possível excluir a tarefa.');
            data.tasks = data.tasks.filter(item => item.id !== id);
            commit();
            if (paths.length) {
                await removeImages(client(), paths, 'A tarefa foi excluída, mas não foi possível remover todas as imagens armazenadas.');
            }
        });
    }

    /** Restaura para o fim da coluna original. */
    async function restoreTask(id) {
        const task = findTask(id);
        if (!task) return;
        const last = activeTasks(task.columnId).pop();
        await updateTask(id, { isArchived: false, position: last ? last.position + 1 : 0 });
    }

    // -------------------- Tags --------------------
    async function createTag(name, color) {
        const row = await run(client().from(T.tags).insert({ name, color: safeColor(color) }).select().single(), 'Não foi possível criar a tag.');
        const tag = rowToTag(row);
        data.tags.push(tag);
        commit();
        return tag;
    }

    async function updateTag(id, patch) {
        const tag = findTag(id);
        if (!tag) return;
        const row = {};
        if (patch.name != null) { tag.name = patch.name; row.name = patch.name; }
        if (patch.color != null) { tag.color = safeColor(patch.color); row.color = tag.color; }
        commit();
        await guarded(() => run(client().from(T.tags).update(row).eq('id', id), 'Não foi possível salvar a tag.'));
    }

    async function deleteTag(id) {
        data.tags = data.tags.filter(t => t.id !== id);
        data.tasks.forEach(t => { t.tagIds = t.tagIds.filter(x => x !== id); });
        commit();
        await guarded(() => run(client().from(T.tags).delete().eq('id', id), 'Não foi possível excluir a tag.'));
    }

    return {
        init, load, getData, findTask, findColumn, findTag, activeTasks, archivedTasks,
        listComments, createComment,
        createColumn, renameColumn, reorderColumns, deleteColumn,
        createTask, updateTask, setTaskTags, moveTask, archiveTask, deleteTask, restoreTask,
        createTag, updateTag, deleteTag, safeColor, DEFAULT_TAG_COLOR
    };
})();
