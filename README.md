# Dashboard e Kanban Serttel

O histórico de chamados fica no Supabase. Use apenas dados sintéticos nos exemplos e testes. A pasta `public/` é distribuída aos navegadores.

O dashboard consulta o papel da conta conectada. Leitores podem consultar e filtrar. Editores podem importar, editar e excluir dados. A associação de cada usuário é administrada no banco. As permissões de colaboração do Kanban são independentes.

Consulte [Banco, recuperação e testes](database/README.md) para configurar um ambiente isolado e validar os contratos da Web e do aplicativo.

## Importar pelo dashboard

A primeira linha da planilha deve conter as colunas abaixo.

| Nome da Coluna | Formato/Tipo | Exemplo de Preenchimento |
| :--- | :--- | :--- |
| **chave** | Texto | QA-01 |
| **resumo** | Texto | Verificar impressora de teste |
| **setor** | Texto | CTB |
| **relator** | Texto | Pessoa de teste |
| **prioridade** | Texto | Alta |
| **resolucao** | Texto | Corrigido |
| **criado** | Data (YYYY-MM-DD) | 2026-01-01 |
| **atualizado** | Data (YYYY-MM-DD) | 2026-01-14 |

## Alertas de prazo no Kanban

O sino ao lado do controle de tema mostra atribuições e prazos das suas tarefas no dashboard e no Kanban. Os avisos internos de prazo usam a antecedência da tarefa, inclusive com o e-mail pausado. A migração `supabase/migrations/20261212011000_kanban_notification_center.sql` mantém os avisos individuais e agendados no Supabase.

Use **Ler todas** para zerar o contador ou **Apagar todas** para limpar seu painel. A migração `supabase/migrations/20261212015800_kanban_notification_dismissal.sql` mantém o registro necessário para que o agendamento não recrie avisos apagados.

Em **Arquivadas**, use **Ver tarefa** para consultar descrição, anexos e comentários. Para alterar o conteúdo, restaure antes a tarefa ou a coluna original. A migração `supabase/migrations/20261212012500_kanban_archived_tasks_read_only.sql` protege também as gravações feitas fora da interface.

Em uma tarefa com prazo, abra **Alerta de prazo por e-mail**. Adicione até 10 destinatários, ajuste a antecedência em horas, ative o envio e salve. A antecedência padrão é de 24 horas. O campo `kanban_tasks.due_date` guarda uma data, com vencimento às 23h59 no horário de Fortaleza. Tarefas vencidas, concluídas, entregues ou arquivadas e notas em colunas privadas ficam fora do envio.

Para editar o assunto, o texto e o botão **Abrir tarefa**, altere `api/_lib/kanban-deadline-email-template.js` e publique a aplicação novamente. A Vercel define o endereço base em `KANBAN_DEADLINE_BOARD_URL`. Depois de abrir o cartão, o quadro remove a âncora do endereço do navegador.

### Configurar

1. Antes do deploy, aplique `supabase/migrations/20261211000000_kanban_deadline_reminders.sql` no banco que já contém o Kanban. A migração inclui destinatários válidos e envios confirmados da versão anterior, se existirem. As configurações do alerta seguem as mesmas permissões de edição da tarefa. Os arquivos SQL ficam na cópia local em `supabase/`, conforme o `.gitignore` do repositório.
2. Na Vercel, defina `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `KANBAN_DEADLINE_BOARD_URL` e `KANBAN_DEADLINE_CRON_SECRET`, com um token aleatório de pelo menos 32 caracteres. Escolha o provedor de envio:
   - **Gmail**: aplique `supabase/migrations/20261211234000_kanban_deadline_gmail.sql`, defina `KANBAN_DEADLINE_PROVIDER=gmail` e configure as quatro variáveis `KANBAN_GMAIL_*` do `.env.example` com uma autorização OAuth que inclua `gmail.send`.
   - **Resend**: verifique o domínio e configure `KANBAN_DEADLINE_PROVIDER=resend`, `RESEND_API_KEY` e `KANBAN_DEADLINE_FROM` como no `.env.example`.
3. Publique a aplicação. Um `GET` para `/api/cron/kanban-deadline-emails` deve retornar `405` com `Allow: POST`, confirmando a presença da rota sem iniciar um envio.
4. No Vault do mesmo projeto Supabase, salve `kanban_deadline_job_url` com a URL HTTPS completa da rota `/api/cron/kanban-deadline-emails`, sem barra final. Salve `kanban_deadline_cron_secret` com o mesmo token configurado em `KANBAN_DEADLINE_CRON_SECRET` na Vercel, sem prefixo `Bearer` e sem espaços. Execute `supabase/schedule_kanban_deadline_emails.sql` para agendar a cada 5 minutos. Se o ambiente ainda tiver o cron antigo do Gmail, desative-o.

### Testar

Em homologação, crie uma tarefa ativa com prazo para amanhã, use antecedência de 72 horas e adicione um e-mail de teste autorizado. Aguarde a execução do cron ou acione a função diretamente com as variáveis locais:

```powershell
Invoke-RestMethod -Method Post -Uri $env:KANBAN_DEADLINE_JOB_URL `
  -Headers @{ Authorization = "Bearer $env:KANBAN_DEADLINE_CRON_SECRET" }
```

Confira a mensagem e abra o link com e sem sessão. Execute o job novamente e confira que a contagem de novos envios fica em zero. Avance o prazo da tarefa um dia e execute outra vez para verificar o novo alerta. Repita com uma tarefa concluída e com o alerta pausado para conferir os filtros. Para executar os testes locais do handler, use `node --test tests/kanban-deadline-emails.test.js`.

O job registra destinatário, prazo, horários, tentativas, estado e ID retornado pelo provedor em `public.kanban_deadline_email_deliveries`. Um envio marcado como `sent` foi aceito pelo provedor. Em caso de erro, consulte `last_error` nessa tabela e os logs da rota Vercel. No Resend, o job reutiliza a mesma chave e o mesmo conteúdo em novas tentativas. No Gmail, retenta após uma recusa explícita recuperável. Se o resultado do envio for incerto, mantém a entrega como `uncertain` para conferência antes de qualquer reenvio. A rota retorna `503` se uma execução encontrar falhas.
