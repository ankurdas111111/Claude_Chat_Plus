// Lint for every hand-written file. src/core/content.js is the de-bundled 1.0.1 workspace (CodeMirror and
// the original UI, ~1.2 MB, changed only through dev/patches/*.py): it is not linted.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['build/**', 'build-firefox/**', 'build-test/**', 'dist/**', 'original-1.0.1/**', '.dev/**', 'artifacts/**', 'node_modules/**', 'src/core/content.js'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.webextensions, __FIREFOX__: 'readonly', __SQL_ENGINE__: 'readonly' },
    },
  },
  {
    files: ['build.mjs', 'dev/**/*.mjs', 'test/**/*.mjs', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
  },
  {
    // e2e helpers run some functions inside the page or the extension worker (page.evaluate / sw.evaluate).
    files: ['test/e2e/**/*.mjs', 'dev/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...globals.webextensions } },
  },
  {
    rules: {
      'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      eqeqeq: ['error', 'smart'],
      'no-implicit-coercion': ['error', { boolean: false, number: true, string: true, disallowTemplateShorthand: false }],
      'no-throw-literal': 'error',
      'no-promise-executor-return': 'error',
      'no-unsafe-optional-chaining': ['error', { disallowArithmeticOperators: true }],
      // `try { chrome.… } catch {}` is the deliberate best-effort pattern for calls that may outlive the page.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
