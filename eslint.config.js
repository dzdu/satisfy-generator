import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'data/', '.shots/', 'web/vendor/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser } },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
      'no-shadow': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-depth': ['error', 5],
      complexity: ['warn', 30],
    },
  },
  {
    // Tests: Node globals; callbacks idiomatically reuse the name of the sim they inspect.
    files: ['tests/**', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-shadow': 'off', 'max-depth': 'off' },
  },
  // Translation tables are data, not logic.
  { files: ['web/src/i18n/ru/**'], rules: { 'max-lines': 'off' } },
];
