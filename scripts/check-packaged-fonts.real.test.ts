import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-packaged-fonts.ts', import.meta.url));

const packaged = "import '@fontsource/fraunces/600-italic.css';\nexport const o = 1;\n";

/** Runs the script on a throwaway project holding app/packagedFonts.ts and `files`. */
function check(files: Readonly<Record<string, string>>) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-packaged-fonts-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  for (const [path, content] of Object.entries({ 'app/packagedFonts.ts': packaged, ...files })) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const result = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The error the script gives for `file`. */
function message(file: string) {
  return (
    `${file} names a Fontsource package. Only app/packagedFonts.ts may load them, for browser ` +
    "tests and stories; the app loads app/fonts.ts's fonts (docs/engineering/dependency-direction.md)."
  );
}

describe('check-packaged-fonts', () => {
  it('passes when only app/packagedFonts.ts names the packages', () => {
    const result = check({
      'app/index.css': "@import 'tailwindcss';\n",
      'app/layout.tsx': "import './index.css';\nexport const l = 1;\n",
      'src/components/View.tsx': 'export const v = 1;\n',
    });
    expect(result.stderr).toBe('');
    expect(result.stdout).toBe(
      'No file in app or src but app/packagedFonts.ts names @fontsource.\n',
    );
    expect(result.status).toBe(0);
  });

  // The ways in a review of #432 found rev-dep doesn't see, each in a folder of its own.
  it('fails a CSS @import, a CSS url() and a <link> to a package, under app/ and src/', () => {
    const result = check({
      'app/index.css': "@import 'tailwindcss';\n@import '@fontsource/fraunces/600-italic.css';\n",
      'src/styles/fonts.css':
        "@font-face {\n  src: url('../../node_modules/@fontsource/fraunces/files/fraunces-latin-600-italic.woff2');\n}\n",
      'app/r/Head.tsx':
        'export function Head() {\n  return <link rel="stylesheet" href="/node_modules/@fontsource/fraunces/600-italic.css" />;\n}\n',
    });
    expect(result.stderr).toBe(
      `${[message('app/index.css'), message('app/r/Head.tsx'), message('src/styles/fonts.css')].join('\n')}\n`,
    );
    expect(result.stdout).toBe('');
    expect(result.status).toBe(1);
  });
});
