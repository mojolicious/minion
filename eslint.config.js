import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import importX from 'eslint-plugin-import-x';
import prettierPlugin from 'eslint-plugin-prettier';
import vue from 'eslint-plugin-vue';
import globals from 'globals';

export default [
  js.configs.recommended,
  ...vue.configs['flat/strongly-recommended'],
  prettier,
  {
    languageOptions: {ecmaVersion: 2022, globals: {...globals.browser, ...globals.node}, sourceType: 'module'},
    plugins: {'import-x': importX, prettier: prettierPlugin},
    rules: {
      'prettier/prettier': 'error',
      'import-x/order': [
        'error',
        {
          groups: ['type', 'builtin', ['sibling', 'parent'], 'index', 'object'],
          'newlines-between': 'never',
          alphabetize: {order: 'asc', caseInsensitive: true}
        }
      ]
    }
  }
];
