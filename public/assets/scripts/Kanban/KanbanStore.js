
const KanbanStore = (function () {
    'use strict';

    const T = { columns: 'kanban_columns', tags: 'kanban_tags', tasks: 'kanban_tasks', taskTags: 'kanban_task_tags' };
    const COMMENT_TABLE = 'kanban_comments';
    const COMMENT_IMAGE_TABLE = 'kanban_comment_images';
    const PROFILE_TABLE = 'profiles';
    const AVATAR_BUCKET = 'profile-avatars';
    const IMAGE_BUCKET = 'kanban-comment-images';
    const MAX_COMMENT_LENGTH = 2000;
    const MAX_COMMENT_IMAGE_SIZE = 5 * 1024 * 1024;
    const MAX_COMMENT_IMAGES = 5;
    const ATTACH_TABLE = 'kanban_task_attachments';
    const ATTACH_BUCKET = 'kanban-task-attachments';
    const MAX_PDF_SIZE = 10 * 1024 * 1024;
    const MAX_TASK_ATTACHMENTS = 10;
    const DEFAULT_TAG_COLOR = '#6B7280';
    const INTERNAL_USERNAME = /^(?:user_[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
    const STATUS_TAG_ALIASES = [
        ['em andamento', 'em progresso'],
        ['concluido', 'concluida']
    ];

    const data = { columns: [], archivedColumns: [], tags: [], tasks: [] };
    const profileCache = new Map();
    let avatarByName = new Map();
    let profileNames = [];

    let channel = null;
    let attachChannel = null;
    let refetchTimer = null;
    let onRemoteChange = null;
    let snapshot = '';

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


    function safeColor(value) {
        return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : DEFAULT_TAG_COLOR;
    }

    function normalizeLoadName(value) {
        return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
    }

    function uniqueAssignees(values) {
        const names = new Map();
        for (const value of values) {
            const name = String(value || '').trim().replace(/\s+/g, ' ');
            const key = normalizeLoadName(name);
            if (key && !names.has(key)) names.set(key, name);
        }
        return [...names.values()];
    }

    function normalizeStatusName(value) {
        return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    function equivalentStatusNames(value) {
        const normalized = normalizeStatusName(value);
        return STATUS_TAG_ALIASES.find(names => names.includes(normalized)) || [normalized];
    }

    function statusTagForColumn(columnId) {
        const column = findColumn(columnId);
        if (!column || column.isPrivate) return null;
        const names = equivalentStatusNames(column.title);
        const exact = data.tags.find(tag => normalizeStatusName(tag.name) === normalizeStatusName(column.title));
        return exact || data.tags.find(tag => names.includes(normalizeStatusName(tag.name))) || null;
    }

    function columnStatusTags(columnId) {
        if (findColumn(columnId)?.isPrivate) return {};
        const statusIds = data.columns.map(column => statusTagForColumn(column.id)?.id).filter(Boolean);
        return {
            status_tag_ids: [...new Set(statusIds)],
            status_tag_id: statusTagForColumn(columnId)?.id || null
        };
    }

    function withColumnStatusTag(tagIds, { status_tag_ids = [], status_tag_id = null }) {
        const statusIds = new Set(status_tag_ids);
        const result = [...new Set(tagIds.filter(id => findTag(id) && (!statusIds.has(id) || id === status_tag_id)))];
        if (status_tag_id && !result.includes(status_tag_id)) result.push(status_tag_id);
        return result;
    }

    function byPosition(a, b) { return (a.position - b.position) || 0; }

    function commit() { snapshot = JSON.stringify(data); }

    async function guarded(fn) {
        try { return await fn(); }
        catch (err) {
            try { await load(); }
            catch (reloadError) { console.error('[Kanban] Falha ao recarregar o estado após uma gravação malsucedida.', reloadError); }
            throw err;
        }
    }

    function rowToColumn(r) { return { id: r.id, title: r.title, position: r.position || 0, isPrivate: !!r.is_private, ownerId: r.owner_id || null, isArchived: !!r.is_archived }; }
    function rowToTag(r) { return { id: r.id, name: r.name, color: safeColor(r.color), position: r.position || 0 }; }
    function rowToTask(r) {
        return {
            id: r.id,
            key: r.task_key,
            version: r.mobile_version,
            summary: r.title,
            description: r.description || '',
            columnId: r.column_id,
            sector: r.sector,
            priority: r.priority || 'Média',
            assignees: uniqueAssignees(r.assignee_names ?? [r.assignee_name]),
            comments: r.comments_count || 0,
            attachments: r.attachments_count || 0,
            isArchived: !!r.is_archived,
            archivedWithColumn: !!r.archived_with_column,
            reminderEnabled: !!r.reminder_enabled,
            reminderHours: r.reminder_hours ?? 24,
            reminderRecipients: r.reminder_recipients || [],
            dueDate: r.due_date || '',
            position: r.position || 0,
            tagIds: (r.kanban_task_tags || []).map(x => x.tag_id)
        };
    }

    const TASK_FIELD_TO_COLUMN = {
        summary: 'title', description: 'description', columnId: 'column_id', sector: 'sector', dueDate: 'due_date',
        reminderEnabled: 'reminder_enabled', reminderHours: 'reminder_hours', reminderRecipients: 'reminder_recipients',
        priority: 'priority',
        comments: 'comments_count', attachments: 'attachments_count', isArchived: 'is_archived', position: 'position'
    };

    async function pages(query, message) {
        const rows = [];
        query.order('id');
        for (let offset = 0; ; offset += 200) {
            const page = await run(query.range(offset, offset + 199), message);
            rows.push(...page);
            if (page.length < 200) return rows;
        }
    }

    async function byIds(ids, query, message) {
        const rows = [];
        for (let i = 0; i < ids.length; i += 60) {
            rows.push(...await pages(query(ids.slice(i, i + 60)), message));
        }
        return rows;
    }

    let loadTail = Promise.resolve();
    function load() {
        const result = loadTail.then(readBoard);
        loadTail = result.catch(() => {});
        return result;
    }

    async function readBoard() {
        const c = client();
        const initialSnapshot = snapshot;
        const [cols, tags, tasks, metadata, profiles] = await Promise.all([
            pages(c.from(T.columns).select('*').order('position'), 'Erro ao carregar colunas.'),
            pages(c.from(T.tags).select('*').order('position').order('created_at'), 'Erro ao carregar tags.'),
            pages(c.from(T.tasks).select('*').order('position'), 'Erro ao carregar tarefas.'),
            pages(c.from('kanban_board_metadata_v1').select('id,file_count,links'), 'Erro ao carregar vínculos de tags e anexos.'),
            pages(c.from(PROFILE_TABLE).select('id, username, avatar_url'), 'Erro ao carregar perfis.')
        ]);
        if (initialSnapshot !== snapshot) {
            scheduleRefetch(true);
            return;
        }
        const details = new Map(metadata.map(item => [item.id,item]));
        if (details.size !== tasks.length || tasks.some(task => !details.has(task.id))) {
            throw new Error('O quadro mudou durante a leitura. Atualize novamente.');
        }
        tasks.forEach(task => { task.kanban_task_tags = details.get(task.id).links; });
        const allColumns = cols.map(rowToColumn).sort(byPosition);
        data.columns = allColumns.filter(c => !c.isArchived);
        data.archivedColumns = allColumns.filter(c => c.isArchived);
        data.tags = tags.map(rowToTag);
        data.tasks = tasks.map(rowToTask);
        const loadedProfiles = profiles || [];
        profileNames = loadedProfiles.map(p => p.username);
        avatarByName = new Map(loadedProfiles.map(p => [normalizeLoadName(p.username), p.avatar_url || '']));
        data.tasks.forEach(task => { task.attachments = Number(details.get(task.id).file_count); });
        lastRead = new Date().toLocaleTimeString('pt-BR');
        commit();
    }

    let lastRead = null;
    function warnOffline() {
        if (!document.getElementById('kbSyncWarning')) {
            const warning = document.createElement('button');
            warning.id = 'kbSyncWarning';
            warning.className = 'kb-btn';
            warning.textContent = 'Quadro desatualizado' + (lastRead ? ' desde ' + lastRead : '') + '. Tentar novamente';
            warning.onclick = () => scheduleRefetch(true, 0);
            document.getElementById('kbCreateBtn')?.before(warning);
        }
    }
    let forceRefresh = false;
    let retryDelay = 1000;
    function scheduleRefetch(forceNotify, delay = 300) {
        forceRefresh ||= forceNotify === true;
        clearTimeout(refetchTimer);
        refetchTimer = setTimeout(async () => {
            const force = forceRefresh;
            forceRefresh = false;
            const before = snapshot;
            try {
                await load();
                retryDelay = 1000;
                document.getElementById('kbSyncWarning')?.remove();
            } catch {
                warnOffline();
                scheduleRefetch(true, retryDelay);
                retryDelay = Math.min(60000, retryDelay * 2);
                return;
            }
            if ((force || snapshot !== before) && typeof onRemoteChange === 'function') onRemoteChange();
        }, delay);
    }

    function reconnect() { scheduleRefetch(true); }

    function subscribe() {
        const c = client();
        window.addEventListener('online', reconnect);
        window.addEventListener('offline', warnOffline);
        window.addEventListener('focus', reconnect);
        if (channel) c.removeChannel(channel);
        channel = c.channel('kanban_realtime');
        Object.values(T).forEach(table => {
            channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => scheduleRefetch(false));
        });
        [COMMENT_TABLE, COMMENT_IMAGE_TABLE, PROFILE_TABLE].forEach(table => {
            channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => scheduleRefetch(true));
        });
        channel.subscribe(status => {
            if (status === 'SUBSCRIBED') reconnect();
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') scheduleRefetch(true, 1500);
        });

        if (attachChannel) c.removeChannel(attachChannel);
        attachChannel = c.channel('kanban_attachments_realtime');
        attachChannel.on('postgres_changes', { event: '*', schema: 'public', table: ATTACH_TABLE }, () => scheduleRefetch(true));
        attachChannel.subscribe(status => {
            if (status === 'SUBSCRIBED') reconnect();
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') scheduleRefetch(true, 1500);
        });
    }

    async function init(onChange) {
        onRemoteChange = onChange;
        await load();
        subscribe();
    }

    function getData() { return data; }
    function avatarForName(name) { return avatarByName.get(normalizeLoadName(name)) || ''; }
    function assigneeNames() {
        return uniqueAssignees(profileNames)
            .filter(name => !INTERNAL_USERNAME.test(name))
            .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }
    function findTask(id) { return data.tasks.find(t => t.id === id); }
    function findColumn(id) { return data.columns.find(c => c.id === id) || data.archivedColumns.find(c => c.id === id); }
    function isTaskArchived(task) { return !!task && (task.isArchived || !!findColumn(task.columnId)?.isArchived); }
    function assertTaskEditable(task) {
        if (isTaskArchived(task)) throw new Error('A tarefa arquivada é somente leitura. Restaure-a para fazer alterações.');
    }
    function findTag(id) { return data.tags.find(t => t.id === id); }
    function activeTasks(columnId) {
        return data.tasks.filter(t => t.columnId === columnId && !t.isArchived).sort(byPosition);
    }
    function archivedTasks() {
        const archivedIds = new Set(data.archivedColumns.map(c => c.id));
        return data.tasks.filter(t => t.isArchived && !archivedIds.has(t.columnId));
    }
    function archivedColumnTasks(columnId) { return data.tasks.filter(t => t.columnId === columnId); }

    function normalizeUsername(value) {
        return String(value || '').trim().replace(/\s+/g, ' ');
    }

    function validateUsername(value) {
        const username = normalizeUsername(value);
        if (username.length < 3 || username.length > 60
            || !/^[\p{L}\p{N}][\p{L}\p{N} ._]*[\p{L}\p{N}]$/u.test(username)
            || INTERNAL_USERNAME.test(username)) {
            throw new Error('Use de 3 a 60 caracteres: letras, números, espaços, ponto ou sublinhado. O nome não pode começar ou terminar com espaço ou pontuação.');
        }
        return username;
    }

    async function getProfile(userId) {
        if (!userId) return null;
        const profile = await run(
            client().from(PROFILE_TABLE).select('id, username, avatar_url, created_at, updated_at').eq('id', userId).maybeSingle(),
            'Não foi possível carregar seu perfil.'
        );
        if (profile) profileCache.set(profile.id, profile);
        else profileCache.delete(userId);
        return profile;
    }

    async function updateUsername(value) {
        const username = validateUsername(value);
        const c = client();
        const { data: authData, error: authError } = await c.auth.getUser();
        if (authError) {
            console.error('[Kanban] Não foi possível validar a sessão para atualizar o username.', authError);
            throw new Error('Não foi possível validar sua sessão. Entre novamente.');
        }
        if (!authData.user) throw new Error('Entre novamente para atualizar seu username.');

        const { data: profile, error } = await c.from(PROFILE_TABLE)
            .update({ username })
            .eq('id', authData.user.id)
            .select('id, username, avatar_url, created_at, updated_at')
            .single();
        if (error) {
            console.error('[Kanban] Falha ao atualizar username.', error);
            if (error.code === '23505' || error.constraint === 'profiles_username_key') {
                throw new Error('Este username já está em uso. Escolha outro.');
            }
            if (error.code === '42501') {
                throw new Error('O banco recusou a alteração. Confirme que você está conectado à sua própria conta e que a migração de permissões de perfil foi executada.');
            }
            if (error.code === 'PGRST116') {
                throw new Error('Seu perfil não foi encontrado. Execute a migração de usernames no Supabase e entre novamente.');
            }
            if (error.code === '23514' || error.code === '23502') {
                throw new Error('Username inválido. Use de 3 a 60 caracteres: letras maiúsculas ou minúsculas, números, espaços, ponto ou sublinhado.');
            }
            throw new Error('Não foi possível atualizar o username. Tente novamente.');
        }
        profileCache.set(profile.id, profile);
        return profile;
    }

    async function uploadAvatar(file) {
        if (!file) throw new Error('Selecione uma imagem.');
        if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) throw new Error('Use uma imagem JPEG, PNG, GIF ou WebP.');
        if (file.size > 5 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 5 MB.');
        const c = client();
        const { data: authData, error: authError } = await c.auth.getUser();
        if (authError || !authData.user) throw new Error('Entre novamente para alterar sua foto.');
        const userId = authData.user.id;
        const ext = (file.name.match(/\.(jpe?g|png|gif|webp)$/i) || ['.png'])[0].toLowerCase();
        const path = `${userId}/${Date.now()}${ext}`;
        await run(c.storage.from(AVATAR_BUCKET).upload(path, file, { upsert: true, cacheControl: '3600' }), 'Não foi possível enviar a foto.');
        const { data: publicUrl } = c.storage.from(AVATAR_BUCKET).getPublicUrl(path);
        const avatarUrl = publicUrl && publicUrl.publicUrl;
        const { data: updatedProfile, error } = await c.from(PROFILE_TABLE)
            .update({ avatar_url: avatarUrl })
            .eq('id', userId)
            .select('id, username, avatar_url')
            .single();
        if (error) {
            console.error('[Kanban] Não foi possível vincular a foto ao perfil.', error);
            try { await c.storage.from(AVATAR_BUCKET).remove([path]); }
            catch (cleanupError) { console.warn('[Kanban] Não foi possível remover a foto enviada após falha ao vincular.', cleanupError); }
            if (error.code === '42703' || /avatar_url/i.test(error.message || '')) {
                throw new Error('A coluna avatar_url não existe. Execute a migração 20261130_kanban_profiles_tags_notifications.sql no Supabase e atualize o esquema da API.');
            }
            if (error.code === '42501') {
                throw new Error('O banco recusou a gravação da foto. Execute a migração 20261130_kanban_profiles_tags_notifications.sql para liberar a atualização do perfil.');
            }
            if (error.code === 'PGRST116') {
                throw new Error('Perfil não encontrado para vincular a foto. Entre novamente ou contate o administrador.');
            }
            throw new Error(`Não foi possível vincular a foto ao perfil${error.message ? `: ${error.message}` : '.'}`);
        }
        return applyProfileAvatar(updatedProfile);
    }

    function applyProfileAvatar(profile) {
        const name = normalizeLoadName(profile.username);
        const avatar = profile.avatar_url || '';
        profileCache.set(profile.id, profile);
        avatarByName.set(name, avatar);
        return profile;
    }

    async function updateProfileAvatar(c, userId, value, errorMessage) {
        const profile = await run(
            c.from(PROFILE_TABLE).update({ avatar_url: value }).eq('id', userId).select('id, username, avatar_url').single(),
            errorMessage
        );
        return applyProfileAvatar(profile);
    }

    async function setAvatarPreset(value) {
        if (!KanbanAvatars.find(value)) throw new Error('Selecione um avatar da galeria.');
        const c = client();
        const { data: authData, error: authError } = await c.auth.getUser();
        if (authError || !authData.user) throw new Error('Entre novamente para alterar seu avatar.');
        return updateProfileAvatar(c, authData.user.id, value, 'Não foi possível salvar o avatar.');
    }

    async function removeAvatar() {
        const c = client();
        const { data: authData, error: authError } = await c.auth.getUser();
        if (authError || !authData.user) throw new Error('Entre novamente para alterar sua foto.');
        const userId = authData.user.id;
        const profile = await getProfile(userId);
        const updated = await updateProfileAvatar(c, userId, null, 'Não foi possível remover o avatar.');
        if (profile && /^https?:\/\//i.test(profile.avatar_url || '')) {
            try {
                const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
                const index = profile.avatar_url.indexOf(marker);
                if (index >= 0) await c.storage.from(AVATAR_BUCKET).remove([decodeURIComponent(profile.avatar_url.slice(index + marker.length))]);
            } catch (error) { console.warn('[Kanban] Não foi possível remover o arquivo antigo da foto.', error); }
        }
        return updated;
    }

    async function inspectFile(file) {
        const name = file && file.name ? `"${file.name}"` : 'O arquivo';
        if (!file || file.size < 1) throw new Error(`${name} está vazio.`);
        const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to));
        let type = '';
        let extension = '';
        let kind = 'image';
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47
            && bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
            type = 'image/png'; extension = 'png';
        } else if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
            type = 'image/jpeg'; extension = 'jpg';
        } else if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') {
            type = 'image/gif'; extension = 'gif';
        } else if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
            type = 'image/webp'; extension = 'webp';
        } else if (ascii(0, 5) === '%PDF-') {
            type = 'application/pdf'; extension = 'pdf'; kind = 'pdf';
        }
        if (!type || (file.type && file.type.toLowerCase() !== type)) {
            throw new Error(`${name}: formato inválido. Use JPEG, PNG, GIF, WebP ou PDF.`);
        }
        if (kind === 'pdf' && file.size > MAX_PDF_SIZE) throw new Error(`${name} excede 10 MB (limite para PDFs).`);
        if (kind === 'image' && file.size > MAX_COMMENT_IMAGE_SIZE) throw new Error(`${name} excede 5 MB (limite para imagens).`);
        return { type, extension, kind };
    }

    async function listComments(taskId) {
        const c = client();
        const comments = await pages(
            c.from(COMMENT_TABLE).select('id, user_id, author_name, content, created_at')
                .eq('task_id', taskId).order('created_at', { ascending: true }),
            'Não foi possível carregar os comentários.'
        );
        if (!comments.length) return [];

        const userIds = [...new Set(comments.map(comment => comment.user_id).filter(Boolean))];
        if (userIds.length) {
            try {
                const profiles = await byIds(userIds,
                    ids => c.from(PROFILE_TABLE).select('id, username, avatar_url').in('id', ids),
                    'Não foi possível carregar os usernames dos comentários.'
                );
                const loadedIds = new Set(profiles.map(profile => profile.id));
                userIds.forEach(userId => { if (!loadedIds.has(userId)) profileCache.delete(userId); });
                profiles.forEach(profile => profileCache.set(profile.id, profile));
            } catch (error) {
                console.warn('[Kanban] Os usernames não puderam ser carregados; serão usados nomes de autor disponíveis.', error);
            }
        }

        const images = await byIds(comments.map(comment => comment.id),
            ids => c.from(COMMENT_IMAGE_TABLE).select('id, comment_id, storage_path, mime_type, byte_size')
                .in('comment_id', ids).order('created_at'),
            'Não foi possível carregar as imagens dos comentários.'
        );
        const signedImages = await Promise.all(images.map(async image => {
            const result = await run(
                c.storage.from(IMAGE_BUCKET).createSignedUrl(image.storage_path, 3600),
                'Não foi possível visualizar uma imagem do comentário.'
            ).catch(() => ({ signedUrl: '' }));
            return {
                id: image.id, commentId: image.comment_id, url: result.signedUrl, mimeType: image.mime_type,
                byteSize: image.byte_size, kind: image.mime_type === 'application/pdf' ? 'pdf' : 'image'
            };
        }));
        return comments.map(comment => ({
            ...comment,
            username: comment.user_id && profileCache.has(comment.user_id)
                ? profileCache.get(comment.user_id).username
                : null,
            avatarUrl: comment.user_id && profileCache.has(comment.user_id)
                ? profileCache.get(comment.user_id).avatar_url || ''
                : '',
            images: signedImages.filter(image => image.commentId === comment.id)
        }));
    }

    async function deleteComment(taskId, commentId) {
        assertTaskEditable(findTask(taskId));
        const c = client();
        const comment = await run(
            c.from(COMMENT_TABLE).select('user_id').eq('id', commentId).eq('task_id', taskId).maybeSingle(),
            'Não foi possível localizar o comentário.'
        );
        if (!comment) throw new Error('Este comentário não está mais disponível.');
        const { user } = await run(c.auth.getUser(), 'Não foi possível validar a permissão para excluir o comentário.');
        if (!user || comment.user_id !== user.id) {
            throw new Error('Você não tem permissão para excluir este comentário.');
        }
        const images = await run(
            c.from(COMMENT_IMAGE_TABLE).select('storage_path').eq('comment_id', commentId),
            'Não foi possível preparar a exclusão das imagens do comentário.'
        );

        const deleted = await run(
            c.from(COMMENT_TABLE).delete().eq('id', commentId).eq('task_id', taskId).select('id').maybeSingle(),
            'Não foi possível excluir o comentário.'
        );
        if (!deleted) throw new Error('Você não tem permissão para excluir este comentário.');

        const task = findTask(taskId);
        if (task) {
            task.comments = Math.max(0, task.comments - 1);
            task.attachments = Math.max(0, task.attachments - images.length);
            commit();
        }
    }

    async function createComment(taskId, content, files, commentId = crypto.randomUUID()) {
        assertTaskEditable(findTask(taskId));
        if (!findTask(taskId)) throw new Error('A tarefa não está mais disponível.');
        const text = String(content || '').trim();
        if (!text || text.length > MAX_COMMENT_LENGTH) {
            throw new Error('O comentário deve conter de 1 a 2.000 caracteres.');
        }
        const selectedFiles = Array.from(files || []);
        if (selectedFiles.length > MAX_COMMENT_IMAGES) {
            throw new Error(`Anexe no máximo ${MAX_COMMENT_IMAGES} arquivos por comentário.`);
        }
        const validatedFiles = await Promise.all(selectedFiles.map(async file => ({
            file,
            ...await inspectFile(file)
        })));
        if (!window.crypto || typeof window.crypto.randomUUID !== 'function') {
            throw new Error('Este navegador não permite gerar identificadores seguros para as imagens.');
        }

        const c = client();
        const session = await c.auth.getSession();
        const actor = session.data.session?.user.id;
        if (!actor) throw new Error('Entre novamente para enviar o comentário.');
        const paths = [];
        for (const [index, item] of validatedFiles.entries()) {
            const path = `${taskId}/${commentId}/${actor}/${index}.${item.extension}`;
            const { error } = await c.storage.from(IMAGE_BUCKET).upload(path, item.file, { contentType: item.type, upsert: false });
            if (error && String(error.statusCode) !== '409' && error.error !== 'Duplicate') {
                const existing = await c.from(COMMENT_TABLE).select('id').eq('task_id',taskId).eq('user_id',actor).eq('id',commentId).maybeSingle();
                if (!existing.data) throw new Error('Não foi possível enviar um anexo do comentário.');
            }
            paths.push(path);
        }
        const comment = await run(c.rpc('mobile_publish_comment_v1', {
            p_task_id: taskId, p_id: commentId, p_content: text, p_files: paths
        }), 'Não foi possível confirmar o comentário e seus anexos. Tente novamente.');

        const task = findTask(taskId);
        if (task) { task.comments += 1; task.attachments += validatedFiles.length; commit(); }
        return comment;
    }

    function attachmentFileName(file, extension) {
        const clean = Array.from(String(file?.name || ''), ch => ch.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(ch) ? '_' : ch).join('').trim().slice(0, 200);
        return clean || `anexo.${extension}`;
    }

    function inspectAttachment(file) { return inspectFile(file); }

    async function listTaskAttachments(taskId) {
        const c = client();
        const rows = await pages(
            c.from(ATTACH_TABLE).select('id, user_id, file_name, storage_path, mime_type, byte_size, created_at')
                .eq('task_id', taskId).order('created_at', { ascending: true }),
            'Não foi possível carregar os anexos.'
        );
        return Promise.all(rows.map(async row => {
            let url = '';
            try {
                const signed = await run(c.storage.from(ATTACH_BUCKET).createSignedUrl(row.storage_path, 3600), 'Não foi possível abrir um anexo.');
                url = signed.signedUrl;
            } catch (error) { console.warn('[Kanban] URL assinada indisponível para um anexo.', error); }
            return {
                id: row.id, userId: row.user_id, fileName: row.file_name, mimeType: row.mime_type,
                byteSize: row.byte_size, createdAt: row.created_at,
                kind: row.mime_type === 'application/pdf' ? 'pdf' : 'image', url
            };
        }));
    }

    async function uploadTaskAttachments(taskId, files, progress) {
        const task = findTask(taskId);
        if (!task) throw new Error('A tarefa não está mais disponível.');
        assertTaskEditable(task);
        const selected = Array.from(files || []);
        if (!selected.length) return 0;
        if (!window.crypto || typeof window.crypto.randomUUID !== 'function') {
            throw new Error('Este navegador não permite gerar identificadores seguros para os anexos.');
        }
        const c = client();
        const { count, error: countError } = await c.from(ATTACH_TABLE).select('id', { count: 'exact', head: true }).eq('task_id', taskId);
        if (countError) { console.error('[Kanban] Contagem de anexos', countError); throw new Error('Não foi possível verificar os anexos da tarefa.'); }
        if ((count || 0) + selected.length > MAX_TASK_ATTACHMENTS) {
            throw new Error(`Cada tarefa aceita até ${MAX_TASK_ATTACHMENTS} anexos (já tem ${count || 0}).`);
        }
        const validated = await Promise.all(selected.map(async file => ({ file, ...await inspectFile(file) })));

        let saved = 0;
        const fail = message => {
            const error = new Error(saved ? `${saved} de ${validated.length} anexos enviados. ${message}` : message);
            error.uploadedAttachments = saved;
            throw error;
        };
        for (const item of validated) {
            progress?.(saved);
            const id = window.crypto.randomUUID();
            const path = `${taskId}/${id}.${item.extension}`;
            const upload = await c.storage.from(ATTACH_BUCKET).upload(path, item.file, { contentType: item.type, upsert: false }).catch(() => fail('Conexão interrompida.'));
            if (upload.error) {
                console.error('[Kanban] Upload de anexo', upload.error);
                fail(`Não foi possível enviar "${item.file.name}".`);
            }
            const insert = await c.from(ATTACH_TABLE).insert({
                id, task_id: taskId, file_name: attachmentFileName(item.file, item.extension),
                storage_path: path, mime_type: item.type, byte_size: item.file.size
            }).then(response => response, () => fail('Não foi possível confirmar o anexo.'));
            if (insert.error) {
                console.error('[Kanban] Registro de anexo', insert.error);
                fail(`Não foi possível salvar "${item.file.name}".`);
            }
            saved += 1;
            task.attachments += 1;
            commit();
        }
        return saved;
    }

    async function deleteTaskAttachment(taskId, attachmentId) {
        assertTaskEditable(findTask(taskId));
        const c = client();
        const row = await run(
            c.from(ATTACH_TABLE).select('storage_path').eq('id', attachmentId).eq('task_id', taskId).maybeSingle(),
            'Não foi possível localizar o anexo.'
        );
        if (!row) throw new Error('Este anexo não está mais disponível.');
        await run(c.from(ATTACH_TABLE).delete().eq('id', attachmentId).eq('task_id', taskId).select('id').single(), 'Não foi possível excluir o anexo.');
        const task = findTask(taskId);
        if (task) { task.attachments = Math.max(0, task.attachments - 1); commit(); }
    }

    async function createColumn(title, isPrivate) {
        const position = data.columns.length ? Math.max(...data.columns.map(c => c.position)) + 1 : 0;
        const payload = { title, position };
        if (isPrivate) payload.is_private = true;
        const { data: row, error } = await client().from(T.columns).insert(payload).select().single();
        if (error) {
            console.error('[Kanban] Não foi possível criar a coluna.', error);
            const missingMigration = isPrivate && (error.code === 'PGRST204' || error.code === '42703' || /is_private|owner_id/i.test(error.message || ''));
            throw new Error(missingMigration
                ? 'Coluna privada indisponível: aplique a migração 20261126_kanban_private_columns.sql no Supabase.'
                : 'Não foi possível criar a coluna.');
        }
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

    function archiveRpcError(error, fallback) {
        console.error('[Kanban] ' + fallback, error);
        const missing = error && (error.code === 'PGRST202' || error.code === '42883' || /kanban_(archive|restore)_column/i.test(error.message || ''));
        if (missing) return new Error('Arquivar colunas indisponível: aplique a migração 20261127_kanban_archive_columns.sql no Supabase.');
        if (error && /Só quem criou/i.test(error.message || '')) return new Error('Só quem criou a coluna pode arquivá-la ou restaurá-la.');
        return new Error(fallback);
    }

    async function archiveColumn(id) {
        const { error } = await client().rpc('kanban_archive_column', { col_id: id });
        if (error) throw archiveRpcError(error, 'Não foi possível arquivar a coluna.');
        await load();
    }

    async function restoreColumn(id) {
        const { error } = await client().rpc('kanban_restore_column', { col_id: id });
        if (error) throw archiveRpcError(error, 'Não foi possível restaurar a coluna.');
        await load();
    }

    async function deleteColumn(id, moveToId) {
        if (data.tasks.some(task => task.columnId === id && isTaskArchived(task))) {
            throw new Error('Restaure as tarefas arquivadas desta coluna antes de excluí-la.');
        }
        await guarded(async () => {
            if (moveToId) {
                const moving = data.tasks.filter(t => t.columnId === id);
                const base = activeTasks(moveToId).length;
                const statusTags = columnStatusTags(moveToId);
                const items = moving.map((t, i) => ({
                    id: t.id, version: t.version, column_id: moveToId, position: base + i,
                    ...statusTags
                }));
                moving.forEach((t, i) => {
                    t.columnId = moveToId;
                    t.position = base + i;
                    t.tagIds = withColumnStatusTag(t.tagIds, statusTags);
                });
                if (items.length) await run(client().rpc('web_task_move_v1', { items }), 'Não foi possível mover as tarefas da coluna.');
            }
            await run(client().from(T.columns).delete().eq('id', id), 'Não foi possível excluir a coluna.');
            if (moveToId) await load();
            data.tasks = data.tasks.filter(t => t.columnId !== id);
            data.columns = data.columns.filter(c => c.id !== id);
            data.columns.forEach((c, i) => { c.position = i; });
            commit();
            if (data.columns.length) {
                await run(client().rpc('kanban_reorder_columns', { ids: data.columns.map(c => c.id) }), 'Não foi possível reordenar as colunas.');
            }
        });
    }

    async function saveTaskAtomic(id, patch) {
        const existing = id ? findTask(id) : null;
        if (id && !existing) throw new Error('A tarefa não está mais disponível.');
        if (existing) assertTaskEditable(existing);
        const row = {};
        for (const [field, column] of Object.entries(TASK_FIELD_TO_COLUMN)) {
            if (!Object.hasOwn(patch, field) || ['position', 'comments', 'attachments'].includes(field)) continue;
            const value = patch[field];
            row[column] = ['dueDate', 'description'].includes(field) ? value || null : value;
        }
        if (patch.assignees) row.assignee_names = uniqueAssignees(patch.assignees);
        const params = {
            p_id: id, p_mutation: patch.mutationId || crypto.randomUUID(),
            p_version: id ? patch.baseVersion ?? existing.version : null,
            p_fields: row, p_tags: patch.tagIds ?? null
        };
        return guarded(async () => {
            const { data: result, error } = await client().rpc('web_task_save_v1', params);
            if (error?.code === 'PT409') {
                const conflict = new Error('A tarefa ou as tags mudaram. Seu rascunho foi mantido.');
                conflict.conflict = true;
                throw conflict;
            }
            if (error || !result?.id) throw new Error('Não foi possível confirmar a gravação. Confira a conexão e tente novamente.');
            const task = rowToTask(result);
            const index = data.tasks.findIndex(t => t.id === task.id);
            if (index < 0) data.tasks.push(task);
            else {
                task.attachments = data.tasks[index].attachments;
                data.tasks[index] = task;
            }
            commit();
            return task;
        });
    }

    function createTask(fields) { return saveTaskAtomic(null, fields); }
    function updateTask(id, patch) { return saveTaskAtomic(id, patch); }
    function setTaskTags(id, tagIds) { return updateTask(id, { tagIds }); }

    async function moveTask(taskId, columnId, nextId, prevId) {
        const task = findTask(taskId);
        if (!task) return;
        assertTaskEditable(task);
        const fromColumn = task.columnId;
        const dest = activeTasks(columnId).filter(t => t.id !== taskId);
        let index = dest.length;
        if (nextId) { const i = dest.findIndex(t => t.id === nextId); if (i >= 0) index = i; }
        else if (prevId) { const i = dest.findIndex(t => t.id === prevId); if (i >= 0) index = i + 1; }
        dest.splice(index, 0, task);

        const changedColumn = fromColumn !== columnId;
        const statusTags = changedColumn ? columnStatusTags(columnId) : {};
        if (changedColumn) task.tagIds = withColumnStatusTag(task.tagIds, statusTags);
        const items = [];
        dest.forEach((t, i) => {
            if (t.columnId !== columnId || t.position !== i) {
                t.columnId = columnId; t.position = i;
                items.push({ id: t.id, version: t.version, column_id: columnId, position: i, ...(t.id === taskId ? statusTags : {}) });
            }
        });
        if (fromColumn !== columnId) {
            activeTasks(fromColumn).forEach((t, i) => {
                if (t.position !== i) { t.position = i; items.push({ id: t.id, version: t.version, column_id: fromColumn, position: i }); }
            });
        }
        commit();
        if (items.length) await guarded(async () => {
            await run(client().rpc('web_task_move_v1', { items }), 'O quadro mudou ou está indisponível. Verifique a posição antes de mover novamente.');
            await load();
        });
    }

    async function archiveTask(id) {
        await updateTask(id, { isArchived: true });
    }

    async function deleteTask(id) {
        const task = findTask(id);
        if (!task) return;
        assertTaskEditable(task);
        await guarded(async () => {
            await run(client().from(T.tasks).delete().eq('id', id).eq('mobile_version', task.version).select('id').single(),
                'A tarefa mudou ou não está disponível para exclusão. Atualize o quadro.');
            data.tasks = data.tasks.filter(item => item.id !== id);
            commit();
        });
    }

    async function restoreTask(id) {
        const task = findTask(id);
        if (!task?.isArchived) return;
        if (findColumn(task.columnId)?.isArchived) throw new Error('Restaure a coluna para reativar esta tarefa.');
        const last = activeTasks(task.columnId).pop();
        const position = last ? last.position + 1 : 0;
        await guarded(async () => {
            await run(client().from(T.tasks).update({ is_archived: false, position })
                .eq('id', id).eq('is_archived', true).select('id').single(), 'Não foi possível restaurar a tarefa.');
            await load();
        });
    }

    async function createTag(name, color) {
        const position = data.tags.reduce((max, tag) => Math.max(max, tag.position), -1) + 1;
        const row = await run(client().from(T.tags).insert({ name, color: safeColor(color), position }).select().single(), 'Não foi possível criar a tag.');
        const tag = rowToTag(row);
        data.tags.push(tag);
        commit();
        return tag;
    }

    async function reorderTags(ids) {
        const ordered = ids.map(id => findTag(id)).filter(Boolean);
        if (ordered.length !== data.tags.length || new Set(ids).size !== data.tags.length) {
            throw new Error('A ordem das tags está incompleta. Atualize o quadro e tente novamente.');
        }
        data.tags = ordered;
        data.tags.forEach((tag, position) => { tag.position = position; });
        commit();
        await guarded(async () => {
            const c = client();
            await Promise.all(data.tags.map(tag => run(
                c.from(T.tags).update({ position: tag.position }).eq('id', tag.id),
                'Não foi possível salvar a ordem das tags.'
            )));
        });
        return true;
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
        init, load, getData, findTask, findColumn, findTag, isTaskArchived, activeTasks, archivedTasks,
        listComments, createComment, deleteComment, getProfile, updateUsername, uploadAvatar, setAvatarPreset, removeAvatar, avatarForName,
        assigneeNames, assigneeKey: normalizeLoadName, uniqueAssignees,
        inspectAttachment, listTaskAttachments, uploadTaskAttachments, deleteTaskAttachment,
        createColumn, renameColumn, reorderColumns, deleteColumn, archiveColumn, restoreColumn, archivedColumnTasks,
        createTask, updateTask, setTaskTags, moveTask, archiveTask, deleteTask, restoreTask,
        createTag, updateTag, deleteTag, reorderTags, safeColor, DEFAULT_TAG_COLOR, MAX_TASK_ATTACHMENTS
    };
})();
