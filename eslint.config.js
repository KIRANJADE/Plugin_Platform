import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

const forbid = (patterns, message) => ({
  'no-restricted-imports': ['error', { patterns: patterns.map((group) => ({ group: [group], message })) }],
});

const pluginRule = (other) =>
  forbid(
    [
      '**/apps/**',
      '@platform/api',
      '@platform/web',
      'mongodb',
      '@nestjs/*',
      `**/plugins/${other}/**`,
      `../../${other}/**`,
      `../../../${other}/**`,
      `@platform/plugin-${other}-*`,
    ],
    'Plugins may import only @platform/plugin-sdk, their own files and approved public packages.',
  );

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'apps/web/public/plugins/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      'no-console': 'error',
    },
  },
  { files: ['plugins/notes/**/*.ts', 'plugins/notes/**/*.tsx'], rules: pluginRule('audit') },
  { files: ['plugins/audit/**/*.ts', 'plugins/audit/**/*.tsx'], rules: pluginRule('notes') },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    rules: forbid(
      [
        '**/apps/api/**',
        '@platform/api',
        '@nestjs/*',
        'mongodb',
        '**/plugins/*/ui/**',
        '**/plugins/*/api/**',
        '@platform/plugin-*-ui',
        '@platform/plugin-*-api',
      ],
      'The web app may import only @platform/plugin-sdk.',
    ),
  },
  {
    files: ['apps/api/**/*.ts'],
    rules: forbid(
      ['**/apps/web/**', '@platform/web', 'react', 'react-dom', '**/plugins/*/api/**', '**/plugins/*/ui/**'],
      'The API loads plugins through manifests, never by import.',
    ),
  },
  { files: ['eslint.config.js'], rules: { 'no-restricted-imports': 'off' } },
);
