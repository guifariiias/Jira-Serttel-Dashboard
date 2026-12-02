# Guia para Adição e Importação de Chamados

Este documento detalha como adicionar novos chamados diretamente no código (hardcode) através do arquivo `MonthsData.js` e quais as estruturas necessárias para realizar a importação em lote via dashboard utilizando o arquivo `Estrutura_Chamados.xlsx`.

---

## 1. Adicionando Chamados Hardcode (MonthsData.js)

Os dados mensais de chamados estão estruturados como arrays de objetos JavaScript [cite: 1]. Para adicionar um novo chamado via hardcode, você precisa inserir um novo objeto dentro do array correspondente ao mês desejado (por exemplo, `JANEIRO_DATA`, `FEVEREIRO_DATA`, etc.) [cite: 1].

### Estrutura Necessária

Cada objeto de chamado deve conter obrigatoriamente as seguintes chaves baseadas na estrutura existente [cite: 1]:

*   **`chave`** (String): O identificador único do chamado (ex: `"TOTSVC-7312"`) [cite: 1].
*   **`resumo`** (String): Uma breve descrição do problema ou solicitação [cite: 1].
*   **`setor`** (String): O departamento relacionado ao chamado (ex: `"CTB"`, `"TIC"`, `"Call Center"`) [cite: 1].
*   **`relator`** (String): O nome ou e-mail de quem abriu o chamado [cite: 1].
*   **`prioridade`** (String): O nível de urgência (ex: `"Alta"`, `"Média"`, `"Crítica"`, `"Trivial"`) [cite: 1].
*   **`resolucao`** (String): O status final do chamado (ex: `"Corrigido"`, `"Itens concluídos"`, `"Recusado"`) [cite: 1].
*   **`criado`** (String): A data de criação no formato `YYYY-MM-DD` [cite: 1].
*   **`atualizado`** (String): A data da última atualização no formato `YYYY-MM-DD` [cite: 1].

### Exemplo de Inserção

Para adicionar um novo chamado, basta incluir a estrutura abaixo no final da lista do array correspondente:

```javascript
{
    chave: "TOTSVC-9999",
    resumo: "Exemplo de novo chamado adicionado manualmente",
    setor: "TIC",
    relator: "nome.sobrenome@serttel.com.br",
    prioridade: "Alta",
    resolucao: "Pendente",
    criado: "2026-09-03",
    atualizado: "2026-09-03"
}
```

---

## 2. Importando via Dashboard (Estrutura_Chamados.xlsx)

Para facilitar a atualização em lote através de um dashboard, você pode realizar o upload utilizando o arquivo `Estrutura_Chamados.xlsx`. 

### Colunas Necessárias

Para que a plataforma consiga ler e processar o arquivo corretamente convertendo os dados para a estrutura interna requerida [cite: 1], a planilha deve conter as seguintes colunas na primeira linha (cabeçalho). Elas espelham a exata estrutura dos objetos descritos no `MonthsData.js` [cite: 1]:

| Nome da Coluna | Formato/Tipo | Exemplo de Preenchimento |
| :--- | :--- | :--- |
| **chave** | Texto | TOTSVC-7312 |
| **resumo** | Texto | FOLHA COMPT 04/2025 - FILIAL 34... |
| **setor** | Texto | CTB |
| **relator** | Texto | Hellen |
| **prioridade** | Texto | Alta |
| **resolucao** | Texto | Corrigido |
| **criado** | Data (YYYY-MM-DD) | 2026-01-01 |
| **atualizado** | Data (YYYY-MM-DD) | 2026-01-14 |

## Modo de manutenção

Na Vercel (Project Settings → Environment Variables) defina `MAINTENANCE_MODE=1` e faça Redeploy para colocar o site em manutenção (503). Volte para `0` e faça Redeploy para reabrir. Opcional: `MAINTENANCE_BYPASS_TOKEN` + `https://seu-site/?bypass=<token>` libera a equipe.
