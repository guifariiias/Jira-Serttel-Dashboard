'use strict';
// transformers.js — converte respostas do Jira para o formato INTERNO já usado pelo dashboard:
//   { chave, resumo, setor, relator, prioridade, resolucao, criado, atualizado }
// Campos extras ficam agrupados em `jira` (referência externa) e não alteram o contrato atual.
// Todos os campos são tratados como opcionais: a resposta real pode omitir qualquer um deles.

// Prioridades internas observadas: Gravíssima, Crítica, Alta, Média, Baixa, Trivial.
// Nomes já em português (iguais aos internos) passam direto; os nomes padrão do Jira em inglês
// são convertidos. Nome desconhecido é mantido como veio (nada é inventado).
const DEFAULT_PRIORITY_MAP = Object.freeze({
  highest: 'Crítica', high: 'Alta', medium: 'Média', low: 'Baixa', lowest: 'Trivial'
});
const INTERNAL_PRIORITIES = ['Gravíssima', 'Crítica', 'Alta', 'Média', 'Baixa', 'Trivial'];
const UNRESOLVED_LABEL = 'Pendente'; // valor já usado internamente para chamados sem resolução

function mapPriority(name, override) {
  if (!name || typeof name !== 'string') return '';
  const lower = name.trim().toLowerCase();
  if (override && typeof override === 'object') {
    const hit = Object.keys(override).find(k => k.trim().toLowerCase() === lower);
    if (hit) return String(override[hit]);
  }
  const internal = INTERNAL_PRIORITIES.find(p => p.toLowerCase() === lower);
  if (internal) return internal;
  return DEFAULT_PRIORITY_MAP[lower] || name.trim();
}

// "2026-01-05T10:20:30.000-0300" -> "2026-01-05" (mantém a data local do Jira, sem deslocar por UTC)
function toDateOnly(iso) {
  const m = typeof iso === 'string' ? iso.match(/^(\d{4}-\d{2}-\d{2})/) : null;
  return m ? m[1] : '';
}

// Atlassian Document Format (ADF) -> texto simples. Aceita string (formato antigo) e null.
function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  const children = () => adfToText(node.content || []);
  switch (node.type) {
    case 'text': return node.text || '';
    case 'hardBreak': return '\n';
    case 'mention': return (node.attrs && node.attrs.text) || '';
    case 'emoji': return (node.attrs && (node.attrs.text || node.attrs.shortName)) || '';
    case 'inlineCard': return (node.attrs && node.attrs.url) || '';
    case 'media':
    case 'mediaSingle':
    case 'mediaGroup': return '[anexo]';
    case 'listItem': return '- ' + children().replace(/\n+$/, '') + '\n';
    case 'paragraph':
    case 'heading':
    case 'blockquote':
    case 'codeBlock': return children() + '\n';
    default: return children();
  }
}

function optionText(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(optionText).filter(Boolean).join(', ');
  if (typeof v === 'object') return String(v.value || v.name || v.displayName || '');
  return String(v);
}

function extractSector(fields, cfg) {
  const fieldId = cfg && cfg.jira && cfg.jira.sectorFieldId;
  if (fieldId && fields[fieldId] != null) {
    const v = optionText(fields[fieldId]);
    if (v) return v;
  }
  if (Array.isArray(fields.components) && fields.components.length) return optionText(fields.components[0]);
  return '';
}

function toInternalIssue(issue, cfg) {
  const f = (issue && issue.fields) || {};
  const baseUrl = (cfg && cfg.jira && cfg.jira.baseUrl) || '';
  const key = (issue && issue.key) || '';
  const out = {
    chave: key,
    resumo: f.summary || '',
    setor: extractSector(f, cfg),
    relator: (f.reporter && (f.reporter.displayName || f.reporter.emailAddress)) || '',
    prioridade: mapPriority(f.priority && f.priority.name, cfg && cfg.jira && cfg.jira.priorityMap),
    resolucao: (f.resolution && f.resolution.name) || UNRESOLVED_LABEL,
    criado: toDateOnly(f.created),
    atualizado: toDateOnly(f.updated),
    jira: {
      id: (issue && issue.id) || '',
      key,
      url: baseUrl && key ? `${baseUrl}/browse/${key}` : '',
      projectKey: (f.project && f.project.key) || '',
      status: f.status
        ? { name: f.status.name || '', category: (f.status.statusCategory && f.status.statusCategory.key) || '' }
        : null,
      assignee: (f.assignee && (f.assignee.displayName || f.assignee.emailAddress)) || ''
    }
  };
  if (f.description != null) out.descricao = adfToText(f.description).trim();
  return out;
}

function toInternalComment(c) {
  return {
    id: (c && c.id) || '',
    autor: (c && c.author && c.author.displayName) || '',
    texto: adfToText(c && c.body).trim(),
    criado: (c && c.created) || '',
    atualizado: (c && c.updated) || ''
  };
}

// Somente metadados: o conteúdo do anexo exige autenticação e não é repassado ao navegador.
function toInternalAttachment(a) {
  return {
    id: (a && a.id) || '',
    nome: (a && a.filename) || '',
    tipo: (a && a.mimeType) || '',
    tamanho: (a && a.size) || 0,
    criado: (a && a.created) || ''
  };
}

function toInternalTransition(t) {
  return {
    id: (t && t.id) || '',
    nome: (t && t.name) || '',
    para: t && t.to ? { name: t.to.name || '', category: (t.to.statusCategory && t.to.statusCategory.key) || '' } : null
  };
}

function toInternalSla(response) {
  const values = (response && response.values) || [];
  return values.map(s => {
    const ongoing = s.ongoingCycle || null;
    const completed = s.completedCycles || [];
    return {
      id: s.id || '',
      nome: s.name || '',
      emAndamento: ongoing ? {
        estourado: Boolean(ongoing.breached),
        pausado: Boolean(ongoing.paused),
        metaMs: (ongoing.goalDuration && ongoing.goalDuration.millis) ?? null,
        decorridoMs: (ongoing.elapsedTime && ongoing.elapsedTime.millis) ?? null,
        restanteMs: (ongoing.remainingTime && ongoing.remainingTime.millis) ?? null,
        limite: (ongoing.breachTime && ongoing.breachTime.iso8601) || null
      } : null,
      ciclosConcluidos: completed.length,
      ciclosEstourados: completed.filter(c => c.breached).length
    };
  });
}

module.exports = {
  mapPriority, toDateOnly, adfToText, extractSector,
  toInternalIssue, toInternalComment, toInternalAttachment, toInternalTransition, toInternalSla,
  DEFAULT_PRIORITY_MAP, UNRESOLVED_LABEL
};
