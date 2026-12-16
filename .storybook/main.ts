// Storybook's configuration: where stories are, the addons, and the build's Vite config.
// docs/engineering/stories.md says how stories are written and run. Its sidecar,
// docs/engineering/stories.meta.md, says why this file is as it is; read it only when changing or
// questioning this file.

import type { StorybookConfig } from '@storybook/nextjs-vite';
import react from '@vitejs/plugin-react';

const config: StorybookConfig = {
  stories: ['../{app,src}/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y', '@storybook/addon-vitest', '@storybook/addon-mcp'],
  framework: { name: '@storybook/nextjs-vite', options: {} },
  // Telemetry would send usage data to storybook.js.org. The scripts also set
  // STORYBOOK_DISABLE_TELEMETRY, since the boot event fires before this loads.
  core: { disableTelemetry: true },
  // The framework ignores next.config.ts's `reactCompiler: true`, so this compiles stories and the
  // components they render with the React Compiler, as vitest.config.ts does for tests. It comes
  // first, as React's installation guide says the compiler must: after the framework's own
  // transform turns JSX into calls, the compiler leaves a component that calls no hook uncompiled.
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: [
      react({ babel: { plugins: ['babel-plugin-react-compiler'] } }),
      ...(viteConfig.plugins ?? []),
    ],
  }),
};

export default config;
