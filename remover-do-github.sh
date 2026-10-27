#!/usr/bin/env bash
# Rode na raiz do repositório clonado (onde fica o index.html).
# Tira do GitHub os itens abaixo SEM apagar os arquivos do seu computador.
set -e
git rm -r --cached --ignore-unmatch \
  backup desenvolvimento docs supabase tests api \
  Estrutura_Chamados.xlsx .env.example vercel.json
git rm --cached --ignore-unmatch gitignore   # arquivo antigo sem o ponto
git add .gitignore index.html kanban.html src
git commit -m "Atualiza index/kanban e src a partir de desenvolvimento, remove modal de login e tira pastas internas do repositório"
echo "Pronto. Revise com 'git show --stat HEAD' e depois: git push"
