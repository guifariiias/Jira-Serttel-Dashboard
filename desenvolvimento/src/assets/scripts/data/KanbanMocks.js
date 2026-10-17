// KanbanMocks.js — constantes do Quadro Kanban (prioridades, setores, responsáveis sugeridos).
// As tarefas, colunas e tags NÃO ficam mais aqui: vêm do Supabase (ver Kanban/KanbanStore.js
// e supabase/kanban_schema.sql, que contém os dados iniciais de exemplo).

/**
 * @typedef {'Baixa'|'Média'|'Alta'|'Crítica'} KanbanPriority
 *
 * @typedef {Object} KanbanTask
 * @property {string} id             UUID da tarefa (kanban_tasks.id).
 * @property {string} key            Chave do chamado (ex.: "TOTSVC-1024").
 * @property {string} summary        Título (kanban_tasks.title).
 * @property {string} description
 * @property {string} columnId       Coluna atual (kanban_columns.id).
 * @property {string} sector
 * @property {KanbanPriority} priority
 * @property {string} assignee       Nome do responsável ('' = sem responsável).
 * @property {string} assigneeAvatar URL do avatar (opcional).
 * @property {number} comments
 * @property {number} attachments
 * @property {boolean} isArchived
 * @property {number} position
 * @property {string[]} tagIds
 *
 * @typedef {{id: string, title: string, position?: number}} KanbanColumnDef
 * @typedef {{id: string, name: string, color: string}} KanbanTag
 */

/** Ordem exibida no agrupamento por Prioridade (da mais para a menos urgente). */
const KANBAN_PRIORITIES = ['Crítica', 'Alta', 'Média', 'Baixa'];

const KANBAN_SECTORS = ['Suporte', 'Desenvolvimento', 'Engenharia', 'Design', 'UX', 'DevOps', 'QA'];

const KANBAN_ASSIGNEES = ['Ana', 'Carlos', 'Felipe', 'João', 'Júlia', 'Luísa', 'Maria', 'Pedro'];
