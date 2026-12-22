#!/usr/bin/env node
// Runs the stories this branch's changes could affect as tests, with their accessibility checks, as
// changed-tests.ts chooses them. With none to run, it says so and exits 0.
// docs/engineering/stories.md#running-them says when to run it; its sidecar says why it chooses as
// it does, and what that misses.
//
// Usage: npm run test:stories:changed
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { runChanged, type Suite } from './changed-tests.ts';
import { isStory } from './stop-hook/select.ts';

export const STORIES: Suite = {
  called: { one: 'story', many: 'stories' },
  script: 'test:stories',
  isTest: isStory,
  // rev-dep lists no CSS or JSON, so the stylesheet and the currencies, which .storybook/preview.ts
  // and every amount load, are named here. It follows no `@/` import when it can't read
  // tsconfig.json, and says nothing. Storybook's Next.js plugin loads next.config.ts.
  shared: [
    '.storybook/main.ts',
    '.storybook/preview.ts',
    'app/index.css',
    'next.config.ts',
    'postcss.config.js',
    'src/domain/money/iso4217.json',
    'tsconfig.json',
    'vitest.config.ts',
  ],
  sharedFolders: ['.storybook'],
  // None: a story shows what the domain, sync and services give it.
  quietFolders: [],
  // Those that render the page, `next` for its own copy of React; those that make its data, its
  // styles and its fonts; those that build it; the accessibility rules; Storybook; and those that
  // drive the browser and set its version.
  packages: [
    'babel-plugin-react-compiler',
    'lucide-react',
    'next',
    'qrcode-generator',
    'react',
    'react-dom',
    'temporal-polyfill',
    'yjs',
    'zod',
    'zod-temporal',
    '@fontsource/fraunces',
    '@fontsource/jetbrains-mono',
    '@fontsource/plus-jakarta-sans',
    '@tailwindcss/postcss',
    'postcss',
    'tailwind-merge',
    'tailwindcss',
    '@vitejs/plugin-react',
    'vite',
    'axe-core',
    '@storybook/addon-a11y',
    '@storybook/addon-mcp',
    '@storybook/addon-vitest',
    '@storybook/nextjs-vite',
    'storybook',
    '@vitest/browser-playwright',
    'playwright',
    'vitest',
  ],
};

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = runChanged(STORIES);
