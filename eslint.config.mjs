import _import from 'eslint-plugin-import';
import { fixupPluginRules } from '@eslint/compat';
import globals from 'globals';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import { FlatCompat } from '@eslint/eslintrc';
import { jsdoc } from 'eslint-plugin-jsdoc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all,
});

/**
 * defined that all functions should be documented.
 *
 * We do not automatical add empty documentation (cause that isn't very helpful)
 */
const jsDocRequireJsdocConfig = {
  publicOnly: {},
  enableFixer: false,
  require: {
    FunctionDeclaration: true,
    ArrowFunctionExpression: true,
    ClassDeclaration: true,
    ClassExpression: true,
    FunctionExpression: true,
    MethodDefinition: true,
  },
};

/**
 * context for saying "anything that is a jsDoc annotation"
 */
const anyJsDocAnotationContext = ':matches(FunctionDeclaration,ArrowFunctionExpression)';

export default [
  {
    ignores: [
      '**/krill-parser.js',
      '**/krill.pegjs',
      '**/.eslintrc.json',
      '**/server.js',
      '**/tidal-sniffer.js',
      '**/*.jsx',
      '**/tunejs.js',
      'out/**/*',
      '**/postcss.config.js',
      '**/postcss.config.cjs',
      '**/tailwind.config.js',
      '**/tailwind.config.cjs',
      '**/vite.config.js',
      '**/dist/**/*',
      '!**/*.mjs',
      '**/*.tsx',
      '**/*.ts',
      '**/*.json',
      '**/dev-dist',
      '**/dist',
      'src-tauri/target/**/*',
      '**/reverbGen.mjs',
      '**/hydra.mjs',
      '**/jsdoc-synonyms.js',
      'packages/hs2js/src/hs2js.mjs',
      '**/samples',
    ],
  },
  ...compat.extends('eslint:recommended').map((config) => ({
    ...config,
    files: ['**/*.mjs', '**/*.js'],
  })),
  {
    files: ['**/*.mjs', '**/*.js'],

    plugins: {
      import: fixupPluginRules(_import),
    },

    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },

      ecmaVersion: 'latest',
      sourceType: 'module',
    },

    rules: {
      'no-unused-vars': [
        'warn',
        {
          destructuredArrayIgnorePattern: '.',
          ignoreRestSiblings: false,
        },
      ],

      'import/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: true,
        },
      ],

      //TODO enable these and fix the issues
      //'prefer-const': 'error'
      'prefer-object-spread': 'error',
      //'prefer-template': 'error'
      //'require-await': 'error',
      'consistent-return': 'error',
      //'default-param-last': 'error'
      //'eqeqeq': 'error',
      //'func-name-matching': 'error',
      //'guard-for-in': 'error'
      //'no-eq-null': 'error'
      //'no-invalid-this': 'error',
      'no-lonely-if': 'error',
      //'no-loop-func': 'error',
      //'no-param-reassign': 'error'
      //'no-plusplus': 'error'
      'no-sequences': 'error',
      //'no-shadow': 'error',
      'no-throw-literal': 'error',
      //'no-unused-expressions': 'error'
      'no-var': 'error',
    },
  },
  {
    // Properties provided by AudioWorkletGlobalScope
    files: ['packages/superdough/worklets.mjs'],
    languageOptions: {
      globals: {
        currentTime: 'readonly',
        sampleRate: 'readonly',
      },
    },
  },
  jsdoc({
    files: ['packages/**/*.{js,mjs}'],
    config: 'flat/recommended-error',
    rules: {
      'jsdoc/no-undefined-types': [
        'error',
        { definedTypes: ['Pattern', 'Pattern.prototype', 'Hap', 'KabelsalatExpression', 'TimeSpan', 'State', 'reify'] },
      ],
      'jsdoc/check-tag-names': ['error', { definedTags: ['tags', 'synonyms', 'noAutocomplete', 'superdirtOnly'] }],
      'jsdoc/no-restricted-syntax': [
        'error',
        {
          contexts: [
            {
              //@memberof without a .prototype
              comment:
                'JsdocBlock:has(JsdocTag[tag="memberof"]:not([name=/\\.prototype(?:\\s|$)/]):not([description=/\\.prototype(?:\\s|$)/]))',
              context: 'any',
              message: "Use '@memberof <Name>.prototype' instead.",
            },
            {
              context: anyJsDocAnotationContext,
              comment: 'JsdocBlock:not(:has(JsdocTag[tag=/^(global|memberof)$/]))',
              message: 'JSDoc block should be explicitly labeled as @global or @memberof.',
            },
          ],
        },
      ],
      'jsdoc/require-jsdoc': ['error', jsDocRequireJsdocConfig],
      'jsdoc/require-description': 'error',
      'jsdoc/no-defaults': 0, //removes defaults with no alternative
      'jsdoc/tag-lines': 0,
      'jsdoc/require-returns-description': 0,
      'jsdoc/require-param-description': 0,
      'jsdoc/no-multi-asterisks': 0,
      'jsdoc/multiline-blocks': 0,
      'jsdoc/check-alignment': 0,
      'jsdoc/reject-any-type': 0,
      'jsdoc/reject-function-type': 0,
    },
  }),
  jsdoc({
    //TODO add JsDoc Annotation for these files
    files: [
      'packages/core/cyclist.mjs',
      'packages/core/evaluate.mjs',
      'packages/core/neocyclist.mjs',
      'packages/core/repl.mjs',
      'packages/codemirror/**/*.{js,mjs}',
      'packages/csound/**/*.{js,mjs}',
      'packages/desktopbridge/**/*.{js,mjs}',
      'packages/dough/**/*.{js,mjs}',
      'packages/draw/**/*.{js,mjs}',
      'packages/edo/**/*.{js,mjs}',
      'packages/gamepad/**/*.{js,mjs}',
      'packages/midi/**/*.{js,mjs}',
      'packages/mondo/**/*.{js,mjs}',
      'packages/mondough/**/*.{js,mjs}',
      'packages/motion/**/*.{js,mjs}',
      'packages/osc/**/*.{js,mjs}',
      'packages/serial/**/*.{js,mjs}',
      'packages/soundfonts/**/*.{js,mjs}',
      'packages/superdough/**/*.{js,mjs}',
      'packages/tonal/**/*.{js,mjs}',
      'packages/transpiler/**/*.{js,mjs}',
      'packages/vite-plugin-bundle-audioworklet/**/*.{js,mjs}',
      'packages/pattern/**/*.{js,mjs}',
      'packages/webaudio/**/*.{js,mjs}',
    ],
    rules: {
      'jsdoc/require-jsdoc': ['warn', jsDocRequireJsdocConfig],
    },
  }),
];
