import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-entry-imports.ts', import.meta.url));

/** A project laid out like the app, whose route files import only what they may. */
const app = {
  'app/layout.tsx':
    "import type { Metadata } from 'next';\nimport './index.css';\nexport const metadata: Metadata = {};\nexport default function L({ children }) { return children; }\n",
  'app/index.css': 'body {}\n',
  'app/page.tsx':
    "import { Entry } from './RoomApp';\nexport default function P() { return <Entry />; }\n",
  'app/RoomApp.tsx':
    "'use client';\nimport dynamic from 'next/dynamic';\nimport { loadTemporalPolyfill } from '@/polyfills/temporal';\nexport const Entry = dynamic(async () => { await loadTemporalPolyfill(); return import('./_entry/Entry'); }, { ssr: false });\n",
  'app/_entry/Entry.tsx':
    "import { roomPath } from '@/domain/roomPath';\nexport default function Entry() { return roomPath; }\n",
  'src/domain/roomPath.ts': 'export const roomPath = Temporal.Now.instant();\n',
  'src/polyfills/temporal.ts':
    "export async function loadTemporalPolyfill() { await import('temporal-polyfill/global'); }\n",
  'instrumentation-client.ts':
    "import { loadTemporalPolyfill } from './src/polyfills/temporal';\nvoid loadTemporalPolyfill();\n",
};

/** Runs the script, in a throwaway project holding `app` and then `files`. */
function check(files: Readonly<Record<string, string>>) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-entry-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  for (const [path, content] of Object.entries({ ...app, ...files })) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const result = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The error for `file` importing `specifier`. */
function refusal(file: string, specifier: string) {
  return (
    `${file} imports '${specifier}' statically, so it loads before the Temporal polyfill. ` +
    'Load app code with import() in a loader in app/RoomApp.tsx, which installs the polyfill ' +
    'first. Route files, RoomApp and instrumentation-client.ts import only Next.js, React, ' +
    'stylesheets and the modules scripts/check-entry-imports.ts allows.\n'
  );
}

describe('check-entry-imports', () => {
  it('passes route files that reach app code only through a loader', () => {
    expect(check({})).toEqual({
      status: 0,
      stdout: 'None of the 5 modules loaded before the Temporal polyfill imports app code.\n',
      stderr: '',
    });
  });

  it('fails a page that imports app code, through the @/ alias or a relative path', () => {
    expect(
      check({
        'app/r/[room]/page.tsx':
          "import { roomPath } from '@/domain/roomPath';\nimport { Entry } from '../../RoomApp';\nexport default function P() { return <Entry />; }\n",
        'app/r/loading.tsx':
          "import Entry from '../_entry/Entry';\nexport default function L() { return <Entry />; }\n",
      }),
    ).toEqual({
      status: 1,
      stdout: '',
      stderr:
        refusal('app/r/[room]/page.tsx', '@/domain/roomPath') +
        refusal('app/r/loading.tsx', '../_entry/Entry'),
    });
  });

  it('fails RoomApp, the client instrumentation or an allowed module importing a package', () => {
    const result = check({
      'app/RoomApp.tsx': `import 'zod-temporal';\n${app['app/RoomApp.tsx']}`,
      'instrumentation-client.ts': "import 'temporal-polyfill/global';\n",
      'src/polyfills/temporal.ts': "export * from 'temporal-polyfill';\n",
    });

    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr:
        refusal('app/RoomApp.tsx', 'zod-temporal') +
        refusal('instrumentation-client.ts', 'temporal-polyfill/global') +
        refusal('src/polyfills/temporal.ts', 'temporal-polyfill'),
    });
  });

  it('passes a type-only import of app code, which runs nothing', () => {
    const result = check({
      'app/page.tsx':
        "import type { roomPath } from '@/domain/roomPath';\nimport { Entry } from './RoomApp';\nexport type R = typeof roomPath;\nexport default function P() { return <Entry />; }\n",
    });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it("fails a route file that doesn't parse, naming it", () => {
    const result = check({ 'app/page.tsx': 'import {' });

    expect(result.stderr).toMatch(/^app\/page\.tsx doesn't parse: /);
    expect(result.stdout).toBe('');
    expect(result.status).toBe(1);
  });
});
