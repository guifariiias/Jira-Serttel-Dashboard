#!/usr/bin/env bash
# Tira do Git (sem apagar do seu computador) tudo o que o .gitignore declara como privado.
# Rode UMA vez na raiz do repositório, depois dê push.
set -euo pipefail

PRIVATE=(
  _privado
  supabase
  docs
  tests
  # nomes da estrutura antiga (caso ainda estejam rastreados):
  backup descontinuados supabase_sql desenvolvimento src
)

for p in "${PRIVATE[@]}"; do
  git rm -r --cached --ignore-unmatch -q -- "$p"
done
git rm -r --cached --ignore-unmatch -q -- '*.zip' .env .env.local

git add -A
echo
echo "Arquivos privados ainda rastreados (deve estar vazio):"
git ls-files | grep -E '^(_privado|supabase|docs|tests|backup|descontinuados|supabase_sql|desenvolvimento|src)/' || echo "  (nenhum)"
echo
echo "Confira com 'git status' e, se estiver tudo certo:"
echo "  git commit -m \"refactor: nova estrutura (public/, api/) e remove pastas internas do versionamento\" && git push"
echo
echo "ATENÇÃO: o histórico antigo do Git ainda contém esses arquivos. Se algo era sensível,"
echo "gire as chaves e limpe o histórico (git filter-repo)."
