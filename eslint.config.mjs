// @ts-check
// Kept deliberately simple: ESLint's and typescript-eslint's recommended
// rules only (no type-aware rules), with Prettier owning all formatting.

import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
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
  // Must come last: turns off any rule that would clash with Prettier.
  prettier,
);
