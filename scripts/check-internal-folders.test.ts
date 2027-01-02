import { describe, expect, it } from 'vitest';

import { holderOf, problems } from './check-internal-folders.ts';

const file = 'src/components/ui/carousel/internal/slides.ts';

describe('holderOf', () => {
  it('gives the folder that holds the internal/ folder a file is in', () => {
    expect(holderOf(file)).toBe('src/components/ui/carousel');
    expect(holderOf('src/components/ui/carousel/internal/deck/deck.ts')).toBe(
      'src/components/ui/carousel',
    );
  });

  it('gives the nearest one when one internal/ folder is inside another', () => {
    expect(holderOf('src/carousel/internal/deck/internal/card.ts')).toBe(
      'src/carousel/internal/deck',
    );
  });

  it.each([
    'src/components/ui/carousel/Carousel.tsx',
    'src/components/ui/carousel/internal.ts',
    'src/internals/slides.ts',
    'src/not-internal/slides.ts',
  ])('gives none for %s, which is in no internal/ folder', (path) => {
    expect(holderOf(path)).toBeNull();
  });
});

describe('problems', () => {
  it('passes a file imported from the folder that holds it, at any depth, its tests included', () => {
    expect(
      problems([
        {
          file,
          importers: [
            'src/components/ui/carousel/Carousel.tsx',
            'src/components/ui/carousel/Carousel.browser.test.tsx',
            'src/components/ui/carousel/internal/slides.test.ts',
            'src/components/ui/carousel/parts/Dots.tsx',
          ],
        },
      ]),
    ).toEqual([]);
  });

  it('fails each importer outside that folder, naming both and what to import instead', () => {
    expect(
      problems([
        { file, importers: ['app/page.tsx', 'src/components/ui/carousel/Carousel.tsx'] },
        { file: 'src/sync/internal/queue.ts', importers: ['src/components/Queue.tsx'] },
      ]),
    ).toEqual([
      "app/page.tsx imports src/components/ui/carousel/internal/slides.ts, which is private to src/components/ui/carousel/. Import that folder's entry module instead, as docs/engineering/code-layout.md#where-a-module-goes says.",
      "src/components/Queue.tsx imports src/sync/internal/queue.ts, which is private to src/sync/. Import that folder's entry module instead, as docs/engineering/code-layout.md#where-a-module-goes says.",
    ]);
  });

  it.each([
    ['a sibling folder', 'src/components/ui/drawer/Drawer.tsx'],
    ['a folder whose name starts the same', 'src/components/ui/carousel-strip/CarouselStrip.tsx'],
    ['the folder above', 'src/components/ui/Everything.tsx'],
    ['a test elsewhere', 'src/components/ui/drawer/Drawer.browser.test.tsx'],
  ])('fails an importer in %s', (_, importer) => {
    expect(problems([{ file, importers: [importer] }])).toEqual([
      expect.stringContaining(`${importer} imports ${file}`),
    ]);
  });

  it('fails the outer folder’s files importing what an inner internal/ folder holds', () => {
    const inner = 'src/carousel/internal/deck/internal/card.ts';
    expect(problems([{ file: inner, importers: ['src/carousel/Carousel.tsx'] }])).toEqual([
      expect.stringContaining('which is private to src/carousel/internal/deck/.'),
    ]);
  });
});
