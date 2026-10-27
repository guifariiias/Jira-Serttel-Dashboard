#!/usr/bin/env bash
# Rode na raiz do repositório clonado (onde fica o index.html).
# Tira do GitHub os itens abaixo SEM apagar os arquivos do seu computador.
set -e
git rm -r --cached --ignore-unmatch \
  backup desenvolvimento docs supabase tests api \
  Estrutura_Chamados.xlsx .env.example \
  .gitignore gitignore remover-do-github.sh
# .gitignore, gitignore e este script ficam só no seu computador (não são adicionados de volta)
git add index.html kanban.html src vercel.json   # vercel.json precisa ficar no GitHub (URLs sem .html)
git commit -m "Atualiza index/kanban e src, remove modal de login e tira pastas e arquivos internos do repositório"
echo "Pronto. Revise com 'git show --stat HEAD' e depois: git push"
