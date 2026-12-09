// Storybook's configuration: where stories are, the addons, and the build's Vite config.
// docs/engineering/stories.md says how stories are written and run. Its sidecar,
// docs/engineering/stories.meta.md, says why this file is as it is; read it only when changing or
// questioning this file.
import react from '@vitejs/plugin-react';
import type { StorybookConfig } from '@storybook/nextjs-vite';
import { fontHosts, fontStylesheet } from '../app/fonts.ts';

const config: StorybookConfig = {
  stories: ['../{app,src}/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y', '@storybook/addon-vitest', '@storybook/addon-mcp'],
  framework: { name: '@storybook/nextjs-vite', options: {} },
  // Telemetry would reach storybook.js.org, which the sandbox kit's network policy doesn't allow.
  // The scripts also set STORYBOOK_DISABLE_TELEMETRY, since the boot event fires before this loads.
  core: { disableTelemetry: true },
  // The app's fonts, from the module app/layout.tsx links them from.
  previewHead: (head) => `${head}
<link rel="preconnect" href="${fontHosts.stylesheet}" />
<link rel="preconnect" href="${fontHosts.files}" crossorigin="anonymous" />
<link href="${fontStylesheet}" rel="stylesheet" />`,
  // The framework ignores next.config.ts's `reactCompiler: true`, so this compiles stories and the
  // components they render with the React Compiler, as vitest.config.ts does for tests. It comes
  // first: after the framework's own transform turns JSX into calls, the compiler can't tell a
  // component that calls no hook is one, and leaves it uncompiled.
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: [
      react({ babel: { plugins: ['babel-plugin-react-compiler'] } }),
      ...(viteConfig.plugins ?? []),
    ],
  }),
};

export default config;
