# Configurar o Supabase (sincronização em tempo real dos meses importados)

Hoje, quando alguém importa um mês (`Estrutura_Chamados.xlsx`), ele fica salvo só no
`localStorage` daquele navegador — ninguém mais vê. Com o Supabase, a biblioteca de meses
(fixos + importados) passa a viver em um banco compartilhado, e qualquer importação aparece
em tempo real para todo mundo que estiver com o dashboard aberto.

## 1. Criar o projeto no Supabase
1. Acesse https://supabase.com e crie uma conta (ou faça login).
2. Clique em **New Project**, escolha um nome (ex: `serttel-dashboard`) e uma senha de banco
   (guarde-a, mas ela não será usada pelo dashboard — só o Realtime/API são usados aqui).
3. Aguarde a criação do projeto (leva cerca de 1–2 minutos).

## 2. Rodar o script SQL
1. No painel do projeto, abra **SQL Editor** → **New query**.
2. Copie todo o conteúdo de `supabase/schema.sql` (neste projeto) e cole no editor.
3. Clique em **Run**. Isso cria a tabela `saved_months`, as políticas de acesso (RLS) e liga o
   Realtime para essa tabela.

## 3. Pegar a URL e a chave "anon"
1. Vá em **Project Settings** (ícone de engrenagem) → **API**.
2. Copie o valor de **Project URL** (algo como `https://xxxxxxxx.supabase.co`).
3. Copie o valor de **anon public** em **Project API keys**.

## 4. Colar no dashboard
Abra `src/assets/scripts/Supabase.js` e substitua as duas linhas do topo:

```js
const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';       // cole a Project URL aqui
const SUPABASE_ANON_KEY = 'SUA-CHAVE-ANON-PUBLICA-AQUI';       // cole a anon public key aqui
```

Salve, suba para o Vercel (ou abra `index.html` localmente) e pronto: o dashboard passa a
carregar os meses do Supabase e a receber atualizações em tempo real.

## Como funciona por trás
- `Supabase.js` cria o cliente do Supabase e mantém uma cópia local (no `localStorage`, a mesma
  chave `jira_dashboard_months` de sempre) sincronizada com a tabela `saved_months`.
- `Storage.js` continua com a mesma função `saveMonth`/`deleteMonth` de sempre — só que agora,
  além de gravar no `localStorage`, ela também envia a mudança para o Supabase.
- Qualquer usuário conectado recebe essa mudança via **Realtime** (o Supabase avisa
  automaticamente, sem precisar dar F5) e a tela de "Meses salvos" se atualiza sozinha.
- Se o Supabase não estiver configurado (URL/chave ainda com o placeholder), o dashboard
  continua funcionando exatamente como antes — só localStorage, sem sincronizar entre usuários.

## Sobre segurança (importante)
O dashboard hoje usa apenas uma senha simples no navegador (`Access.js`), sem um sistema de
login de verdade. Por isso, o script SQL libera leitura/escrita da tabela para qualquer pessoa
que tenha a chave "anon" (que fica visível no código do site — isso é normal e esperado para
esse tipo de chave). Ou seja: **qualquer pessoa que conseguir abrir o site consegue ler e
alterar os meses salvos**, assim como já podia manipular o `localStorage` antes. Se no futuro
vocês quiserem restringir isso (por exemplo, só quem estiver logado poder importar), a forma
correta é adicionar o Supabase Auth e trocar as políticas `using (true)` do `schema.sql` por
regras baseadas em usuário autenticado.

## Sobre a string do MongoDB que você enviou
Reparei que você colou uma **connection string do MongoDB com usuário e senha reais** na
conversa. Este projeto (na versão que você me enviou) não usa MongoDB em nenhum lugar — os
dados hoje são hardcoded (`MonthsData.js`) ou ficam no `localStorage`/Supabase. Como essa senha
agora está exposta neste chat, o mais seguro é trocá-la (rotacionar a credencial) no Atlas
assim que possível, e nunca colar credenciais de banco diretamente em conversas ou em código
que vai para um repositório público.
