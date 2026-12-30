# Banco compartilhado da Web e do aplicativo

## Ambiente novo

Use um projeto Supabase vazio com Auth, Storage e a publicação supabase_realtime. Aplique **uma vez** [o esquema de 30/12/2026](baseline/20261230_schema.sql) com o papel de administração. Ele contém os objetos do aplicativo, gatilhos, buckets, privilégios e políticas vigentes após a migração 20261230090334. O esquema não contém dados de usuários, arquivos, senhas ou endereços dos editores.

Os arquivos em migrations são incrementais. Em ambiente criado com o esquema acima, aplique apenas os incrementos posteriores ao marco. As quatro migrações mobile anteriores a esse marco também já estão incorporadas. Em produção, use o histórico de supabase_migrations e revise diferenças em um clone. Não execute reset nem reaplique os antigos scripts avulsos de papéis.

Autorize cada membro confirmado no schema dashboard_private por UUID verificado no Auth. Um membro com can_edit = false consulta os chamados. Somente editores gravam e excluem meses e chamados. O cadastro não é automático para novas contas. O acesso ao Kanban é separado e preserva a propriedade de colunas privadas. Ao restaurar dados, confira a lista de membros e seus UUIDs antes de liberar o acesso.

A restauração de conteúdo requer backup próprio de Auth, registros, sequências e arquivos dos buckets. Preserve as referências e a chave de assinatura do Android fora do repositório. A fila de anexos precisa permanecer desativada durante a recuperação até que a conferência de referências termine.

## Jobs

Ative pg_cron e pg_net apenas no ambiente de destino. Configure no Vault kanban_deadline_job_url com a URL HTTPS do endpoint de e-mail e kanban_deadline_cron_secret com a credencial correspondente à Vercel. Configure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e KANBAN_DEADLINE_CRON_SECRET somente no backend dos jobs. Para um projeto novo, após configurar o provedor de e-mail, use [o agendamento](baseline/schedule.sql). Em testes, use serviços simulados e credenciais independentes. O aplicativo mobile também depende da função mobile-release-upload e do certificado de produção.

Excluir uma referência de arquivo agenda a limpeza na mesma transação. O job verifica novamente o identificador do objeto e as referências antes de remover o arquivo via API do Storage. A limpeza tem carência de 15 minutos e roda a cada 10 minutos. Uploads abandonados só entram após sete dias, com corte a partir da instalação da fila. Para acompanhar falhas, consulte dashboard_private.media_cleanup, cron.job_run_details e o status HTTP em net._http_response. Não remova arquivos diretamente por SQL.

## Testes isolados

Na raiz do repositório, execute `node --test qa/*.test.js` e `npm run lint`. O teste de navegador usa Playwright e Chrome com dados sintéticos. O teste de recuperação usa PGlite 0.6.4 em memória, com objetos mínimos que simulam os serviços do Supabase. Os testes não exigem conexão com o banco de produção.

```powershell
$qa = Join-Path $env:TEMP 'serttel-qa-deps'
npm install --prefix $qa --no-save @electric-sql/pglite@0.6.4 playwright
$env:NODE_PATH = Join-Path $qa 'node_modules'
node qa/restore.cjs
node qa/browser.cjs
```

O teste de integração simula objetos do Storage. Execute os arquivos de database/tests somente na instância descartável. Cada ensaio usa rollback. A restauração de esquema em memória não substitui a restauração de backups nem valida os serviços externos do Supabase.
