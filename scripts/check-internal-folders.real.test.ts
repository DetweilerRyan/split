import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const script = fileURLToPath(new URL('./check-internal-folders.ts', import.meta.url));

/** A module with private files, as docs/engineering/code-layout.md lays one out. */
const carousel = {
  'src/ui/carousel/Carousel.ts': "export { slides } from './internal/slides';\n",
  'src/ui/carousel/Carousel.test.ts': "export { slides } from './internal/slides.testing';\n",
  'src/ui/carousel/internal/slides.ts':
    "import { one } from './slide';\nexport const slides = [one];\nexport type Slide = number;\n",
  'src/ui/carousel/internal/slide.ts': 'export const one = 1;\n',
  'src/ui/carousel/internal/slides.testing.ts': "export { slides } from './slides';\n",
  // Neither is code, so rev-dep can't say who imports it.
  'src/ui/carousel/internal/notes.md': '# Notes\n',
  'src/ui/carousel/internal/slides.css': '.slide {}\n',
};

const passes = {
  status: 0,
  stdout: 'Every internal/ folder in src/ is imported only from the folder that holds it.\n',
  stderr: '',
};

/** Runs the script, with the real rev-dep, on a throwaway project with the app's `@/` alias. */
function check(files: Readonly<Record<string, string>>) {
  const cwd = mkdtempSync(join(tmpdir(), 'splitsmart-internal-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  const project = {
    'package.json': JSON.stringify({ name: 'project', type: 'module' }),
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    ...files,
  };
  for (const [path, content] of Object.entries(project)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, [script], {
    cwd,
    encoding: 'utf8',
  });
  return { status, stdout, stderr };
}

/** What the script says of `importer` importing the carousel's slides. */
function refusal(importer: string) {
  return `${importer} imports src/ui/carousel/internal/slides.ts, which is private to src/ui/carousel/. Import that folder's entry module instead, as docs/engineering/code-layout.md#where-a-module-goes says.\n`;
}

describe('check-internal-folders', () => {
  it('passes a project with no src/, and one with no internal/ folder', () => {
    expect(check({})).toEqual(passes);
    expect(check({ 'src/ui/Carousel.ts': 'export const a = 1;\n' })).toEqual(passes);
  });

  it('passes a module whose own files and tests import what it keeps in internal/', () => {
    expect(
      check({ ...carousel, 'app/page.ts': "export { slides } from '@/ui/carousel/Carousel';\n" }),
    ).toEqual(passes);
  });

  it.each([
    ['from app/, through the alias', 'app/page.ts', '@/ui/carousel/internal/slides'],
    ['from app/, by a relative path', 'app/page.ts', '../src/ui/carousel/internal/slides'],
    ['from a sibling folder', 'src/ui/drawer/Drawer.ts', '@/ui/carousel/internal/slides'],
    ['from the folder above', 'src/ui/Everything.ts', './carousel/internal/slides'],
    [
      'past a folder of its own',
      'src/ui/drawer/Drawer.ts',
      './internal/../../carousel/internal/slides',
    ],
    ['from a test elsewhere', 'src/ui/drawer/Drawer.test.ts', '@/ui/carousel/internal/slides'],
  ])('fails an import %s', (_, importer, specifier) => {
    expect(check({ ...carousel, [importer]: `export { slides } from '${specifier}';\n` })).toEqual({
      status: 1,
      stdout: '',
      stderr: refusal(importer),
    });
  });

  it.each([
    ['a type-only import', "import type { Slide } from '@/ui/carousel/internal/slides';\n"],
    ['a dynamic import', "export const load = () => import('@/ui/carousel/internal/slides');\n"],
    ['a re-export of everything', "export * from '@/ui/carousel/internal/slides';\n"],
  ])('fails %s', (_, source) => {
    expect(check({ ...carousel, 'app/page.ts': source })).toEqual({
      status: 1,
      stdout: '',
      stderr: refusal('app/page.ts'),
    });
  });
});
