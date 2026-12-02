#!/usr/bin/env bash
# Tira do GitHub (mas MANTÉM no seu computador) o que não deve ser versionado.
# Rode na raiz do repositório, depois dê push.
set -e

for p in descontinuados supabase_sql supabase backup desenvolvimento docs tests; do
  git rm -r --cached --ignore-unmatch "$p"
done
git rm -r --cached --ignore-unmatch '*.zip' .env .env.local

git add .gitignore middleware.js package.json .env.example readme.md
git commit -m "chore: modo de manutenção e remove pastas internas do versionamento"
echo "Pronto. Agora: git push"
echo "ATENÇÃO: o histórico antigo ainda contém esses arquivos (veja instruções sobre git filter-repo)."
