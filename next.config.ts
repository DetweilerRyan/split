import type { NextConfig } from 'next';

import { checkDeployedEnv, type EnvVariables, parsePublicEnv, throwawayDistDir } from './src/env';

/**
 * The app's config, once `variables` are checked. A malformed public value fails `next build`,
 * naming the variable and the form it takes, as the owner chose for #183. On Vercel's production
 * and preview builds, a missing or malformed server variable fails it too (#243), as does a missing
 * production host, which the home page's MCP address needs (#283). With `THROWAWAY_DIST_DIR` set, it
 * builds into that folder instead of `.next`, keeping no cache, as the entry imports check needs.
 */
export function nextConfig(variables: EnvVariables): NextConfig {
  parsePublicEnv(variables);
  checkDeployedEnv(variables);
  const throwaway = throwawayDistDir(variables);
  return {
    // The entry imports check's own folder, made fresh for each run, so a stale cache in `.next`
    // can't crash its analysis (#315). No later run reads its cache, so Next writes none, as
    // Next's turbopackFileSystemCache docs advise.
    ...(throwaway === null
      ? {}
      : { distDir: throwaway, experimental: { turbopackFileSystemCacheForBuild: false } }),
    // Stops `next dev` writing its own block into AGENTS.md when an agent runs it. docs/engineering/nextjs.md
    // points at Next's guides instead, as the owner chose on #242.
    agentRules: false,
    reactCompiler: true,
    outputFileTracingIncludes: {
      '/api/mcp': ['./skills/receipt-generation/SKILL.md'],
    },
    headers() {
      return Promise.resolve([
        {
          source: '/r/:path*',
          headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
        },
        {
          source: '/ingest',
          headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
        },
      ]);
    },
  };
}

// An entry point Next runs, so it reads the environment (#299).
export default nextConfig(process.env);
