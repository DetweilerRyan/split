import type { NextConfig } from 'next';
// Importing env.ts checks the app's public environment when this config loads, so `next build` fails on a
// malformed value, naming the variable and the form it takes, as the owner chose for #183. On Vercel's
// production and preview builds, a missing or malformed server variable fails it too (#243), as
// does a missing production host, which the home page's MCP address needs (#283).
import { checkDeployedEnv } from './src/env';

checkDeployedEnv();

const nextConfig: NextConfig = {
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

export default nextConfig;
