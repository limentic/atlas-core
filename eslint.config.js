// The Airbnb rules, in their version for TypeScript, the strict rules of typescript-eslint, then Prettier.
// `tsc` is TypeScript 7 (@typescript/native). ESLint needs the API of version 6: that is the package `typescript`.
import { configs as airbnb, plugins } from 'eslint-config-airbnb-extended'
import prettier from 'eslint-plugin-prettier/recommended'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import { configs as typescript } from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['**/*.bundle.*']),
  plugins.stylistic,
  plugins.importX,
  plugins.typescriptEslint,
  airbnb.base.recommended,
  airbnb.base.typescript,
  {
    files: ['**/*.ts'],
    extends: [typescript.strictTypeChecked],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Functions call one another, whatever their order in the file.
      '@typescript-eslint/no-use-before-define': ['error', { functions: false }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { arguments: false } }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true, allowBoolean: true }],
    },
  },
  {
    rules: {
      'import-x/prefer-default-export': 'off',
      // Page elements and 3D objects are changed in place.
      'no-param-reassign': ['error', { props: false }],
      // `void promise` marks a promise nobody waits for.
      'no-void': ['error', { allowAsStatement: true }],
      // Airbnb forbids for...of for the sake of old browsers.
      'no-continue': 'off',
      'no-restricted-syntax': ['error', 'ForInStatement', 'LabeledStatement', 'WithStatement'],
    },
  },
  prettier,
)
