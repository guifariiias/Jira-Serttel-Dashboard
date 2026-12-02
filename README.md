# Serttel Dashboard

Dashboard de chamados (Jira) e quadro de tarefas (Kanban) da Serttel.
Frontend estático + funções serverless na Vercel + Supabase (banco e autenticação).

## Estrutura

```
.
├── public/                  Tudo o que o navegador recebe (Vercel: outputDirectory)
│   ├── index.html           Dashboard de chamados
│   ├── tarefas.html         Quadro de tarefas (Kanban)
│   ├── login.html           Tela de login
│   └── assets/
│       ├── images/
│       ├── scripts/         JS do frontend (data/, Kanban/)
│       └── styles/
├── api/                     Funções serverless (a Vercel exige esta pasta na raiz)
│   ├── _lib/                Código compartilhado (jira/, emailLogin/) — não vira rota
│   ├── auth/email-login.js
│   ├── jira/                health, issues, servicedesk, source
│   └── log-error.js
├── middleware.js            Modo de manutenção
├── scripts/                 Utilitários (SRI das libs de CDN, limpeza do Git)
├── vercel.json              Configuração da Vercel
├── package.json             Scripts (lint) e dependências
├── eslint.config.js
├── .env.example             Variáveis de ambiente (sem valores reais)
└── .github/workflows/       CI (lint)
```

Pastas **locais e privadas** (listadas no `.gitignore`, não vão ao GitHub):
`_privado/` (backups, descontinuados, versão anterior), `supabase/` (SQL do banco),
`docs/` e `tests/`.

## Rodando

```bash
npm install
npm run lint          # ESLint
npm test              # testes (pasta tests/, local)
npm run sri:check     # confere o SRI das libs de CDN (precisa de internet)
```

Para ver o site localmente basta servir a pasta `public/` (ex.: `npx serve public`).

## Variáveis de ambiente

Copie os nomes de `.env.example` para **Vercel → Project Settings → Environment Variables**.
Nunca versione valores reais.

## Modo de manutenção

1. Vercel → Environment Variables: `MAINTENANCE_MODE=1`.
2. Faça **Redeploy**. O site e a `/api` passam a responder **503** com a página de manutenção.
3. Para reabrir: `MAINTENANCE_MODE=0` + Redeploy.

Opcional: defina `MAINTENANCE_BYPASS_TOKEN` e a equipe acessa uma vez
`https://seu-site/?bypass=<token>` para navegar normalmente (cookie de 12 h).
A página de manutenção fica em `middleware.js` (constante `PAGE`).

## Deploy

Push na branch `main` → a Vercel publica. `vercel.json` aponta `outputDirectory` para `public/`.
