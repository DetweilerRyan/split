import { describe, expect, it } from 'vitest';

import {
  isChecked,
  isPrimitive,
  isTestOrStory,
  problems,
  usingFolders,
} from './check-shared-folders.ts';

const file = 'src/components/RoomEntry.tsx';

describe('isTestOrStory', () => {
  it.each([
    'app/RoomApp.test.tsx',
    'app/RoomApp.browser.test.tsx',
    'src/hooks/useX.property.test.ts',
    'src/components/RoomEntry.real.test.ts',
    'src/domain/receipt/seedIssues.testing.ts',
    'src/components/RoomEntry.testing.tsx',
  ])('counts %s as a test', (path) => {
    expect(isTestOrStory(path)).toBe(true);
  });

  it.each(['src/components/RoomEntry.stories.tsx', 'app/RoomApp.stories.ts'])(
    'counts %s as a story',
    (path) => {
      expect(isTestOrStory(path)).toBe(true);
    },
  );

  it.each([
    'app/RoomApp.tsx',
    'app/test/RoomApp.tsx',
    'app/testing/RoomApp.tsx',
    'app/latest.ts',
    'src/hooks/useTesting.ts',
    'src/domain/attesting.ts',
    'app/stories/RoomApp.tsx',
    'src/components/Stories.tsx',
  ])('counts %s as code', (path) => {
    expect(isTestOrStory(path)).toBe(false);
  });
});

describe('isChecked', () => {
  it('checks a module, and one in a folder of its own', () => {
    expect(isChecked('RoomEntry.tsx')).toBe(true);
    expect(isChecked('room-entry/RoomEntry.tsx')).toBe(true);
  });

  it('leaves out the .gitkeep that keeps an empty folder, tests, test helpers and stories', () => {
    expect(isChecked('.gitkeep')).toBe(false);
    expect(isChecked('RoomEntry.browser.test.tsx')).toBe(false);
    expect(isChecked('RoomEntry.testing.tsx')).toBe(false);
    expect(isChecked('RoomEntry.stories.tsx')).toBe(false);
  });

  it("leaves out a document, such as the folder's README or a module's readme", () => {
    expect(isChecked('README.md')).toBe(false);
    expect(isChecked('RoomEntry.readme.md')).toBe(false);
    expect(isChecked('room-entry/RoomEntry.meta.md')).toBe(false);
  });

  it("leaves out an internal/ folder's files, which have one user by design", () => {
    expect(isChecked('room-entry/internal/Part.tsx')).toBe(false);
    expect(isChecked('room-entry/internal/part/Part.tsx')).toBe(false);
    expect(isChecked('room-entry/internal.tsx')).toBe(true);
    expect(isChecked('internals/Part.tsx')).toBe(true);
  });

  it("checks a _ folder's files, since only app/ keeps private code in one", () => {
    expect(isChecked('_room-entry/Part.tsx')).toBe(true);
  });
});

describe('isPrimitive', () => {
  it('counts a module in src/components/ui/, or a folder below it, as a primitive', () => {
    expect(isPrimitive('src/components/ui/Sheet.tsx')).toBe(true);
    expect(isPrimitive('src/components/ui/sheet/Sheet.tsx')).toBe(true);
  });

  it.each([
    'src/components/RoomEntry.tsx',
    'src/components/uix/Sheet.tsx',
    'src/components/room/ui/Sheet.tsx',
    'src/hooks/ui/useSheet.ts',
  ])('counts %s as a feature module, which the check covers', (path) => {
    expect(isPrimitive(path)).toBe(false);
  });
});

describe('usingFolders', () => {
  it("gives each importer's folder once, leaving out tests and stories", () => {
    expect(
      usingFolders([
        'app/ingest/_ingest-entry/IngestEntry.tsx',
        'app/RoomApp.tsx',
        'app/Other.tsx',
        'src/x/Y.browser.test.tsx',
        'src/z/Y.testing.ts',
        'src/w/Y.stories.tsx',
      ]),
    ).toEqual(['app', 'app/ingest/_ingest-entry']);
  });
});

describe('problems', () => {
  it('passes a module used from two folders', () => {
    expect(
      problems([
        { file, importers: ['app/RoomApp.tsx', 'app/ingest/_ingest-entry/IngestEntry.tsx'] },
      ]),
    ).toEqual([]);
  });

  it('fails a module with one user, naming it and the folder to move it to', () => {
    expect(problems([{ file, importers: ['app/RoomApp.tsx'] }])).toEqual([
      'src/components/RoomEntry.tsx is used only from app/. Move it into that folder, beside its one user, as docs/engineering/code-layout.md#where-a-module-goes says. src/components/ and src/hooks/ hold only code used from two or more folders.',
    ]);
  });

  it('fails a module with two users in one folder', () => {
    expect(problems([{ file, importers: ['app/a/One.tsx', 'app/a/Two.tsx'] }])).toEqual([
      expect.stringContaining('src/components/RoomEntry.tsx is used only from app/a/.'),
    ]);
  });

  it("fails a module only tests use, since a test isn't a user", () => {
    expect(
      problems([
        { file, importers: ['app/a/One.test.tsx', 'app/b/Two.browser.test.tsx'] },
        { file: 'src/hooks/useX.ts', importers: [] },
      ]),
    ).toEqual([
      "src/components/RoomEntry.tsx isn't imported outside tests. Move it beside the code that uses it, or delete it, as docs/engineering/code-layout.md#where-a-module-goes says. src/components/ and src/hooks/ hold only code used from two or more folders.",
      expect.stringContaining("src/hooks/useX.ts isn't imported outside tests."),
    ]);
  });

  it("fails one user and a story in another folder, since a story isn't a user", () => {
    expect(
      problems([{ file, importers: ['app/RoomApp.tsx', 'app/a/RoomEntry.stories.tsx'] }]),
    ).toEqual([expect.stringContaining('is used only from app/.')]);
  });

  it('fails one user and a test in another folder', () => {
    expect(
      problems([
        { file, importers: ['app/RoomApp.tsx', 'src/components/RoomEntry.browser.test.tsx'] },
      ]),
    ).toEqual([expect.stringContaining('is used only from app/.')]);
  });

  it('passes when there is nothing to check', () => {
    expect(problems([])).toEqual([]);
  });
});
