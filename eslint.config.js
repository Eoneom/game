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

// Slice 073: the server layer boundaries (`specs/073-hexagonal-architecture/spec.md` §7). Each rule lands in the push
// that clears its boundary; its message names the slice and what the layer may import.
const INFRASTRUCTURE_PACKAGES = [
  'express', 'express/*', 'ws', 'ws/*', 'kysely', 'kysely/*', 'pg', 'pg/*', 'pg-boss', 'pg-boss/*', 'pino', 'pino/*',
  'fs', 'fs/*', 'node:fs', 'node:fs/*', 'net', 'node:net', 'http', 'node:http', 'child_process', 'node:child_process',
]
// Import aliases are matched with `regex`: a `group` entry is a gitignore pattern, where a leading `#` starts a comment.
const DOMAIN_ALIAS_REGEX = '^#(app|command|query|adapter|web)/'
/** Domain specs may use the pure fixtures of `app/test-support/` (AI state, exploration content). */
const DOMAIN_SPEC_ALIAS_REGEX = '^#(app/(?!test-support/)|command/|query/|adapter/|web/)'
/** What `core/` and `content/` may not import. */
const domainRestrictedImports = (layer, aliasRegex) => [
  'error',
  {
    patterns: [
      {
        regex: aliasRegex,
        message: `Slice 073: ${layer}/ is the domain. It may import core/, content/ (types between the two), shared/ and ` +
          '\'assert\', never app/, adapter/ or web/.',
      },
      {
        group: [ '@eoneom/api-client', '@eoneom/api-client/*' ],
        message: `Slice 073: ${layer}/ owns the read models the API client re-exports; it never imports the API client.`,
      },
      {
        regex: '^(\\.\\./)+(app|adapter|web)(/|$)',
        message: `Slice 073: ${layer}/ is the domain. It may import core/, content/ (types between the two) and shared/, ` +
          'never app/, adapter/ or web/ through a relative path.',
      },
      {
        group: INFRASTRUCTURE_PACKAGES,
        message: `Slice 073: ${layer}/ is pure: no infrastructure package (Express, ws, Kysely, pg, pg-boss, pino, Node I/O).`,
      },
    ],
  },
]
/** The `Factory` getters a handler may not call: it reads through `app/` commands and queries instead. */
const WEB_FACTORY_MESSAGE = 'Slice 073: a handler reads through app/ commands and queries, not the repository, a port or ' +
  'content from Factory. web/ may import app/, core/, content/, shared/, the API client and Express; only the health ' +
  'probe and the rate-limit middleware reach infrastructure.'
/** What `adapter/` may import: the infrastructure behind the ports, never the game logic that calls them. */
const ADAPTER_MESSAGE = 'Slice 073: adapter/ implements app/ ports with infrastructure. It may import app/port/, ' +
  'app/event-bus, Factory, core/, content/, shared/, other adapters and the infrastructure packages; never app/ ' +
  'commands, queries, sagas or services (feature ports live in app/service/<feature>/), nor web/. Only ' +
  'job-queue/register-workers.ts, a driving adapter, runs app/ commands.'
/** What `app/` may import: core/, content/, shared/ and itself; infrastructure comes through `Factory` and the ports. */
const APP_MESSAGE = 'Slice 073: app/ runs the game through ports. It may import core/, content/, shared/, app/ ' +
  '(Factory, ports, services, commands, queries) and node:crypto / node:events; never adapter/, web/, the API client ' +
  'or an infrastructure package. The composition root (src/wiring.ts) registers the adapters.'
/** What `app/` may not import; its specs and `app/test-support/` may reach adapters (integration tests). */
const appRestrictedImports = ({ allowAdapter }) => [
  'error',
  {
    patterns: [
      {
        regex: allowAdapter ? '^#web/' : '^#(adapter|web)/',
        message: APP_MESSAGE,
      },
      {
        regex: allowAdapter ? '^(\\.\\./)+web(/|$)' : '^(\\.\\./)+(adapter|web)(/|$)',
        message: APP_MESSAGE,
      },
      {
        group: [ '@eoneom/api-client', '@eoneom/api-client/*' ],
        message: 'Slice 073: app/ returns the read models of core/<feature>/view.ts; it never imports the API client.',
      },
      {
        group: INFRASTRUCTURE_PACKAGES,
        message: APP_MESSAGE,
      },
    ],
  },
]
const webRestrictedFactoryCalls = [
  'error',
  ...[
    'getRepository',
    'getWorldEventService',
    'getRelicContent',
    'getExplorationContent',
  ].map(name => ({
    selector: `CallExpression[callee.object.name='Factory'][callee.property.name='${name}']`,
    message: WEB_FACTORY_MESSAGE,
  })),
  {
    selector: "CallExpression[callee.object.name='Factory'][callee.property.name=/^get.*Port$/]",
    message: WEB_FACTORY_MESSAGE,
  },
]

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
  {
    // Slice 073 §7: `core/` is the pure domain.
    files: [ 'apps/server/src/core/**/*.ts' ],
    rules: { 'no-restricted-imports': domainRestrictedImports('core', DOMAIN_ALIAS_REGEX) },
  },
  {
    // Slice 073 §7: `content/` is domain data, under the same rule as `core/`.
    files: [ 'apps/server/src/content/**/*.ts' ],
    rules: { 'no-restricted-imports': domainRestrictedImports('content', DOMAIN_ALIAS_REGEX) },
  },
  {
    // Domain specs may use the pure fixtures of `app/test-support/`.
    files: [ 'apps/server/src/core/**/*.spec.ts' ],
    rules: { 'no-restricted-imports': domainRestrictedImports('core', DOMAIN_SPEC_ALIAS_REGEX) },
  },
  {
    files: [ 'apps/server/src/content/**/*.spec.ts' ],
    rules: { 'no-restricted-imports': domainRestrictedImports('content', DOMAIN_SPEC_ALIAS_REGEX) },
  },
  {
    // Slice 073 §7: handlers go through `app/`. Specs mock the locator and may import adapters (integration tests).
    files: [ 'apps/server/src/web/**/*.ts' ],
    ignores: [
      'apps/server/src/web/**/*.spec.ts',
      // Exempt: they check infrastructure itself (the database and the job queue, the in-memory limiter).
      'apps/server/src/web/handler/health/ready.ts',
      'apps/server/src/web/middleware/rate-limit.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^#adapter/',
              message: WEB_FACTORY_MESSAGE.replace('not the repository, a port or content from Factory', 'not adapter/'),
            },
          ],
        },
      ],
      'no-restricted-syntax': webRestrictedFactoryCalls,
    },
  },
  {
    // Slice 073 §7 (push 2): `adapter/` is infrastructure. Its specs are under the rule too: none imports app/ logic.
    files: [ 'apps/server/src/adapter/**/*.ts' ],
    ignores: [
      // A driving adapter: it runs app/ commands and sagas from jobs.
      'apps/server/src/adapter/job-queue/register-workers.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^#(web/|command/|query/|app/(command|query|saga|service)(/|$))',
              message: ADAPTER_MESSAGE,
            },
            {
              regex: '^(\\.\\./)+(web|app/(command|query|saga|service))(/|$)',
              message: ADAPTER_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // Slice 073 §7 (push 3): `app/` reaches infrastructure only through `Factory` and the ports.
    files: [ 'apps/server/src/app/**/*.ts' ],
    rules: { 'no-restricted-imports': appRestrictedImports({ allowAdapter: false }) },
  },
  {
    // Integration tests: the specs and fixtures of app/ may import adapters (and only that).
    files: [ 'apps/server/src/app/**/*.spec.ts', 'apps/server/src/app/test-support/**/*.ts' ],
    rules: { 'no-restricted-imports': appRestrictedImports({ allowAdapter: true }) },
  },
)
