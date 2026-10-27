# Preparação para a integração com o Jira (API REST v3 + Jira Service Management)

**Estado: estrutura preparada, integração NÃO ativa.** Nenhum arquivo existente foi modificado; tudo é novo e isolado.
Sem variáveis de ambiente, o sistema se comporta exatamente como antes (dados de `saved_months`/`MonthsData.js` no Supabase).

## 1. Análise do projeto (resumo)

| Item | Encontrado |
|---|---|
| Frontend | HTML + JS puro (sem build, sem `package.json`): `index.html` (dashboard) e `kanban.html` |
| Backend | **Não existe.** Tudo roda no navegador com Supabase (Auth, Postgres, Realtime, Storage) |
| Hospedagem | Vercel (scripts `/_vercel/insights` e `speed-insights`) |
| Chamados do dashboard | Objetos `{chave, resumo, setor, relator, prioridade, resolucao, criado, atualizado}` em `MonthsData.js` (padrão) + tabela `saved_months.issues` (JSONB), cache em `localStorage` (`Storage.js`/`Supabase.js`), importação por XLSX/JSON (`XLSXImporter.js`) |
| Chamados do Kanban | Tabelas `kanban_tasks/columns/tags/task_tags/comments/attachments`, `task_key` gerado por sequence |
| Autenticação | Supabase Auth (e-mail/senha) — `Auth.js`/`Access.js`; RLS "authenticated" nas tabelas do Kanban |

Consequência central: **credenciais do Jira não podem ficar no navegador**, então a integração precisa de funções serverless (Vercel `/api`).

### Riscos de regressão identificados
- `Storage.js` define o global `JIRA_BASE_URL` (link `/browse/`); os módulos novos rodam só no backend, sem colisão.
- Os scripts são carregados na ordem do HTML e compartilham globais: por isso o cliente novo (`TicketDataSource.js`) **não foi incluído** nos HTMLs.
- `saved_months` e a ordem cronológica dependem de `mes/ano`; a camada nova não grava nada ali.
- O Kanban só aceita prioridade `Baixa/Média/Alta/Crítica` (CHECK no banco), mas o dashboard usa também `Gravíssima` e `Trivial`. Ao sincronizar para o Kanban será preciso decidir esse mapeamento.
- Resolução "sem resolução" é `Pendente` no dado atual; o transformer usa o mesmo valor.

## 2. Arquitetura criada

```
api/_lib/jira/        (pasta com "_" não vira rota na Vercel e não é servida como arquivo estático)
  config.js           variáveis de ambiente -> config; padrão sempre 'local'
  client.js           HTTP central: Basic auth, timeout, retentativas (429/502/503/504/rede), SOMENTE GET
  issues.js           busca JQL (/rest/api/3/search/jql, nextPageToken), detalhe, comentários, transições
  serviceDesk.js      JSM: service desks, filas, chamados da fila, SLA
  transformers.js     Jira -> formato interno (mapeamento explícito, campos opcionais, ADF -> texto)
  auth.js             valida o token de sessão do Supabase (falha fechada)
  http.js             envoltório das rotas: método, auth, erros centralizados, no-store
  errors.js           erros normalizados (mensagens públicas sem detalhes sensíveis)
  index.js            composição dos serviços
api/jira/
  source.js           GET /api/jira/source           -> {source: 'local'|'jira'}
  health.js           GET /api/jira/health[?probe=1] -> diagnóstico; probe lê /myself
  issues.js           GET /api/jira/issues?from&to&pageToken&pageSize
  issues/[key].js     GET /api/jira/issues/TOTSVC-1?include=comments,transitions,sla
  servicedesk.js      GET /api/jira/servicedesk?resource=desks|queues|queue-issues
src/assets/scripts/TicketDataSource.js   cliente do frontend (NÃO carregado nos HTMLs ainda)
supabase/migrations/20261026_kanban_tasks_jira_reference.sql   colunas opcionais (aditiva)
supabase/rollback/20261026_kanban_tasks_jira_reference_down.sql
tests/jira/           40 testes (node:test, sem dependências)
.env.example
```

Garantias de projeto:
- **Somente leitura**: o cliente recusa qualquer método ≠ GET (`write_disabled`); as rotas só aceitam GET.
- **Fonte de dados**: `TICKET_DATA_SOURCE` (`local` padrão). Valor inválido ou `jira` sem credenciais => `local`.
- **Frontend independente do Jira**: o transformer devolve o formato interno atual; dados específicos ficam em `jira: {id, key, url, status, ...}`.
- **IDs preservados**: `chave` já é a chave do Jira (ex.: `TOTSVC-7312`) no dashboard; no Kanban `task_key` não muda — a ligação usa as novas colunas `jira_issue_id`/`jira_key`.
- **Service Desk x fila**: `JIRA_SERVICE_DESK_ID` e `JIRA_QUEUE_ID` (74) são variáveis separadas e validadas como numéricas.
- **Segurança**: token só em env do backend; rotas exigem sessão Supabase; respostas de erro não incluem corpo/cabeçalhos do Jira; log só com o código do erro.

## 3. Mapeamento Jira -> interno

| Interno | Jira | Observação |
|---|---|---|
| `chave` | `key` | |
| `resumo` | `fields.summary` | |
| `setor` | `JIRA_SECTOR_FIELD_ID` (custom field) ou `components[0]` | **A definir** após ver o Jira real |
| `relator` | `reporter.displayName` (fallback e-mail) | e-mail pode estar oculto por privacidade |
| `prioridade` | `priority.name` | `Highest/High/Medium/Low/Lowest` -> `Crítica/Alta/Média/Baixa/Trivial`; nomes em português passam direto; `JIRA_PRIORITY_MAP` sobrescreve |
| `resolucao` | `resolution.name` | sem resolução => `Pendente` |
| `criado`/`atualizado` | `created`/`updated` | `YYYY-MM-DD` da data local do Jira (sem deslocar por UTC) |
| `jira.status` | `status.name` + categoria | não mapeado para colunas do Kanban (são dinâmicas) |
| comentários / anexos | `/comment`, `fields.attachment` | anexos: só metadados (sem URL autenticada) |
| SLA | `/rest/servicedeskapi/request/{key}/sla` | falha vira aviso `sla_indisponivel`, não derruba o detalhe |

## 4. Variáveis de ambiente
Veja `.env.example`. Obrigatórias só para ativar: `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TICKET_DATA_SOURCE=jira`. Recomendadas: `JIRA_SERVICE_DESK_ID`, `JIRA_QUEUE_ID`, `JIRA_SECTOR_FIELD_ID`.

## 5. Como testar
```
node --test "tests/jira/*.test.js"
```
Cobre: configuração, transformers, cliente (retry/429/timeout/erros), JQL, paginação, JSM, rotas, autenticação, ausência de segredos no frontend, compilação de todos os scripts, migração aditiva.

## 6. Passos para ativar a integração real (nada disto foi feito)
1. Criar uma conta de integração no Jira com permissão **somente leitura** no projeto TOTSVC e gerar um API token (ou decidir por OAuth 2.0 3LO — hoje só `basic` está implementado).
2. Na Vercel, definir as variáveis (token como *Sensitive*) em **Preview** primeiro, mantendo `TICKET_DATA_SOURCE=local`.
3. Publicar e chamar `GET /api/jira/health?probe=1` logado: deve retornar `probe.ok = true`.
4. Descobrir `JIRA_SERVICE_DESK_ID` (`/api/jira/servicedesk?resource=desks`) e conferir a fila 74 (`resource=queues`, `resource=queue-issues`).
5. Comparar `GET /api/jira/issues?from=...&to=...` com um mês já salvo; ajustar `JIRA_SECTOR_FIELD_ID`, `JIRA_PRIORITY_MAP` e validar os endpoints/campos contra a instância real (incl. o cabeçalho `X-ExperimentalApi` das filas).
6. Aplicar a migração `20261026_kanban_tasks_jira_reference.sql` (se for sincronizar com o Kanban) e decidir o mapeamento de status/prioridade para o Kanban.
7. Incluir `TicketDataSource.js` nos HTMLs e conectar `loadIssues()` ao fluxo de carga (`startDashboardOnce`), mantendo fallback para `local`.
8. Só então definir `TICKET_DATA_SOURCE=jira` em produção. Escrita (status, comentários, criação) e webhooks/sincronização periódica ficam para etapas futuras.

## 7. Limitações
- **Nada foi validado contra um Jira real** (sem rede/credenciais aqui): endpoints, nomes de campos e o formato da resposta de filas/SLA seguem a documentação e precisam de conferência.
- Não há testes de navegador (dashboard/Kanban/uploads): como nenhum arquivo existente foi alterado, não houve mudança nesses fluxos, mas eles não foram reexecutados.
- Controle por perfil/papel (além de "usuário autenticado" e domínio de e-mail opcional) não foi implementado.
- Na Vercel, a função usa Node padrão do projeto; `api/` com CommonJS não requer `package.json`.
