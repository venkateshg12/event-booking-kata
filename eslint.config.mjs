// @ts-check
// Kept deliberately simple: ESLint's and typescript-eslint's recommended
// rules only (no type-aware rules), with Prettier owning all formatting.

import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import reactHooks from 'eslint-plugin-react-hooks';
import { reactRefresh } from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    // prompts/ holds AI chat history that must stay exactly as exported.
    ignores: ['**/dist/**', '**/coverage/**', '**/.turbo/**', '**/generated/**', 'prompts/**'],
  },
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  // The web app: React's rules, plus the import rules from docs/frontend/01-architecture.md §6.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite()],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/features/*/*'], message: 'Import a feature through its index.ts.' },
          ],
        },
      ],
    },
  },
  {
    // Shared code never depends on a feature or on the app wiring.
    files: ['apps/web/src/{components,hooks,lib,utils,constants}/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*', '@/app/*'],
              message: 'Shared code must not depend on features or app.',
            },
          ],
        },
      ],
    },
  },
  {
    // The router loads pages lazily, so it may import a page file directly.
    files: ['apps/web/src/app/router/routes.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*/*', '!@/features/*/pages'],
              message: 'Import a feature through its index.ts (pages are the exception here).',
            },
          ],
        },
      ],
    },
  },
  {
    // shadcn components export their style helpers next to the component.
    files: ['apps/web/src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  // Must come last: turns off any rule that would clash with Prettier.
  prettier,
);
