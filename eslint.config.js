'use strict';
// ESLint (flat config). Os scripts do navegador compartilham variáveis globais entre arquivos
// (carregados por <script>), por isso "no-undef" e "no-unused-vars" ficam desligados em public/assets/scripts/.
// O foco aqui é pegar erro de sintaxe e bugs óbvios antes do deploy.
const globals = require('globals');

const relaxed = {
  'no-empty': ['warn', { allowEmptyCatch: true }],
  'no-prototype-builtins': 'warn',
  'no-useless-escape': 'warn',
  'no-cond-assign': ['warn', 'except-parens'],
  'no-inner-declarations': 'off',
  'no-redeclare': 'off',
  'no-case-declarations': 'warn',
  'no-fallthrough': 'warn',
  'no-self-assign': 'warn',
  'no-misleading-character-class': 'warn',
  'no-control-regex': 'warn',
  'no-unsafe-finally': 'warn',
  'no-async-promise-executor': 'warn',
  'no-constant-condition': 'warn',
  'no-unused-labels': 'warn',
};

module.exports = [
  { ignores: ['node_modules/**', 'public/assets/scripts/data/MonthsData.js'] },
  {
    files: ['public/assets/scripts/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser, module: 'readonly', supabase: 'readonly', Sortable: 'readonly', Chart: 'readonly', XLSX: 'readonly', jspdf: 'readonly' },
    },
    rules: { ...relaxed, 'no-undef': 'off', 'no-unused-vars': 'off' },
  },
  {
    files: ['middleware.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.node, Response: 'readonly', URL: 'readonly' } },
    rules: { ...relaxed, 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }] },
  },
  {
    files: ['api/**/*.js', 'tests/**/*.js', 'scripts/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node } },
    rules: { ...relaxed, 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }] },
  },
];
