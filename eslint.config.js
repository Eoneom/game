// ESLint flat config for the server and the web (slice 072 §6). Run with `yarn lint` (both) or
// `yarn workspace @eoneom/server lint` / `yarn workspace @eoneom/web lint`.
const { defineConfig } = require('eslint/config')
const js = require('@eslint/js')
const stylistic = require('@stylistic/eslint-plugin')
const reactHooks = require('eslint-plugin-react-hooks')
const tseslint = require('typescript-eslint')

// The style rules of the old `.eslintrc.js` files (ESLint 8 format, which ESLint 10 no longer reads), now from
// `@stylistic`: the core formatting rules are deprecated. Left out, with the findings they had on the code:
// - `object-curly-newline` (minProperties 2), `object-property-newline`, `array-bracket-newline` (minItems 2) and
//   `array-element-newline` (minItems 2): 14,438 / 8,181 / 2,296 / 1,928 findings, the code is not written that way;
// - `implicit-arrow-linebreak` and `function-paren-newline`: their fixes join long lines (196 of 218 fixed lines would
//   exceed 120 characters) and leave `fn(a,)` behind.
// `indent` keeps the old `SwitchCase: 0` (the `@stylistic` default is 1) and `brace-style` allows one-line blocks.
const styleRules = {
  '@stylistic/array-bracket-spacing': [ 'error', 'always' ],
  '@stylistic/arrow-spacing': [ 'error', { before: true, after: true } ],
  '@stylistic/block-spacing': 'error',
  '@stylistic/brace-style': [ 'error', '1tbs', { allowSingleLine: true } ],
  // `generics` ignored: a `.tsx` arrow function needs `<T,>` so its type parameter is not read as JSX.
  '@stylistic/comma-dangle': [
    'error',
    {
      arrays: 'only-multiline',
      objects: 'only-multiline',
      imports: 'only-multiline',
      exports: 'only-multiline',
      functions: 'only-multiline',
      enums: 'only-multiline',
      tuples: 'only-multiline',
      generics: 'ignore',
    },
  ],
  '@stylistic/comma-spacing': [ 'error', { before: false, after: true } ],
  '@stylistic/computed-property-spacing': [ 'error', 'never' ],
  '@stylistic/dot-location': [ 'error', 'property' ],
  '@stylistic/eol-last': [ 'error', 'always' ],
  '@stylistic/function-call-spacing': [ 'error', 'never' ],
  '@stylistic/function-call-argument-newline': [ 'error', 'consistent' ],
  '@stylistic/indent': [ 'error', 2, { SwitchCase: 0 } ],
  '@stylistic/keyword-spacing': [ 'error', { before: true, after: true } ],
  '@stylistic/linebreak-style': [ 'error', 'unix' ],
  '@stylistic/no-multi-spaces': 'error',
  '@stylistic/object-curly-spacing': [ 'error', 'always' ],
  '@stylistic/quotes': [ 'error', 'single' ],
  '@stylistic/semi': [ 'error', 'never' ],
  '@stylistic/template-curly-spacing': [ 'error', 'never' ],
}

module.exports = defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      // Generated: the router tree (`router:generate`) and the Kysely types (`db:codegen`).
      'apps/web/src/routeTree.gen.ts',
      'apps/server/src/adapter/database/types.ts',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: [ 'apps/server/src/**/*.ts', 'apps/web/src/**/*.{ts,tsx}' ],
    plugins: { '@stylistic': stylistic },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      ...styleRules,
      'no-constant-binary-expression': 'error',
      // French typography puts no-break spaces in text (« 12 % », thin spaces in numbers) and in the regexps that
      // read it.
      'no-irregular-whitespace': [
        'error',
        { skipStrings: true, skipTemplates: true, skipRegExps: true, skipJSXText: true, skipComments: true },
      ],
      'no-duplicate-imports': [ 'error', { allowSeparateTypeImports: true } ],
      'no-self-compare': 'error',
      'no-template-curly-in-string': 'error',
      'no-unmodified-loop-condition': 'error',
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          // React Query's `invalidateQueries` never rejects (failed refetches are caught unless `throwOnError`, which
          // no call passes): it is meant to be fired and forgotten from mutations and WebSocket listeners.
          allowForKnownSafeCalls: [
            { from: 'package', package: '@tanstack/query-core', name: 'invalidateQueries' },
          ],
        },
      ],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'after-used',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: [ 'apps/web/src/**/*.{ts,tsx}' ],
    plugins: { 'react-hooks': reactHooks },
    // The rules of hooks only. The plugin's React Compiler rules (`refs`, `set-state-in-effect`, `purity`…) are left
    // out: the web does not use the React Compiler, and they reject patterns it relies on on purpose (latest-value refs
    // written during render, a state reset in an effect).
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Server specs are outside `apps/server/tsconfig.json` (vitest globals), so they get no type information.
    files: [ 'apps/server/src/**/*.spec.ts' ],
    extends: [ tseslint.configs.disableTypeChecked ],
    rules: {
      // Mocks cast with `as any`. These files are not type-checked (see above), so a narrower cast would not be checked
      // either.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
)
