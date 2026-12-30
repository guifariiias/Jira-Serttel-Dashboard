# Operação da Fase 2

Os meses salvos permanecem na base compartilhada. O quadro consulta a visão kanban_board_metadata_v1 com as permissões do usuário. Instale as migrações em ordem antes de atualizar os clientes. A versão móvel 0.2.6 usa as funções com p_actor. As funções anteriores continuam disponíveis para clientes instalados.

## Revisar envio sem confirmação

O painel mostra a quantidade aos editores se um envio ficar em estado incerto por mais de dez minutos. Nenhum reenvio ocorre automaticamente nesse estado. O remetente permanece o mesmo.

Um administrador do banco pode localizar os registros pelo editor SQL do Supabase. Evite copiar destinatários ou o corpo do e-mail para logs.

```sql
select id, updated_at, task_id, due_date, last_error
from public.kanban_deadline_email_deliveries
where status='uncertain' and updated_at<now()-interval '10 minutes'
order by updated_at;
```

No Gmail, pesquise em Enviados pelo Message-ID com o formato `rfc822msgid:kanban-deadline-<id>@gmail.com`. A ausência desse resultado por si só não confirma falha. Se não houver confirmação, mantenha o estado incerto. Quando o provedor confirmar o resultado, execute a função abaixo com parâmetros em uma conexão administrativa. Para envio confirmado, informe o identificador do provedor. Para falha confirmada, informe a referência do incidente sem dados pessoais.

```sql
select public.deadline_reconcile_v1(:id, :updated_at, :envio_confirmado, :evidencia);
```

A revisão exige que o status e a data de atualização ainda coincidam. Ela não envia e-mail. A função é restrita à administração do banco e ao serviço de backend. Não use credenciais administrativas nos clientes.

## Verificação

Use Node 22, npm ci, npm run lint e npm test. A CI instala o PGlite e o Playwright para executar qa/restore.cjs e qa/browser.cjs com dados sintéticos. O primeiro cria um PostgreSQL descartável, restaura a base, aplica migrações posteriores e valida os contratos. O segundo usa Chrome e simula o serviço remoto. A integridade dos recursos externos é validada separadamente com npm run sri:check.
