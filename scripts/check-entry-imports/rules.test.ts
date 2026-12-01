import { describe, expect, it } from 'vitest';
import { isAllowed, isAllowedLazily, isChecked } from './rules.ts';

describe('isChecked', () => {
  it.each([
    'app/page.tsx',
    'app/r/[room]/page.tsx',
    'app/layout.tsx',
    'app/r/[room]/layout.tsx',
    'app/r/[room]/loading.tsx',
    'app/r/[room]/error.tsx',
    'app/global-error.tsx',
    'app/not-found.tsx',
    'app/global-not-found.tsx',
    'app/RoomApp.tsx',
    'instrumentation-client.ts',
    'instrumentation-client.js',
    'src/instrumentation-client.ts',
    'src/instrumentation-client.js',
    'src/polyfills/temporal.ts',
    'src/polyfills/dialogClosedBy.ts',
  ])('checks %s, which loads before the polyfill', (path) => {
    expect(isChecked(path)).toBe(true);
  });

  it.each([
    'app/r/[room]/_room-view/RoomView.root.tsx',
    'app/ingest/_ingest-entry/IngestEntry.tsx',
    'app/api/mcp/route.ts',
    'app/robots.ts',
    'app/r/[room]/_room-view/page.tsx.snap',
    'app/mypage.tsx',
    'src/components/RoomEntry.tsx',
  ])('leaves %s, which loads after it or only on the server, to its own rules', (path) => {
    expect(isChecked(path)).toBe(false);
  });
});

describe('isAllowed', () => {
  it.each([
    'next',
    'next/navigation',
    'react',
    'react/jsx-runtime',
    'react-dom',
    'react-dom/client',
  ])('allows %s', (specifier) => {
    expect(isAllowed({ specifier, resolved: null })).toBe(true);
  });

  it.each([
    'temporal-polyfill/global',
    'zod-temporal',
    'zod',
    'nextra',
    'react-markdown',
    'lucide-react',
  ])('refuses the package %s', (specifier) => {
    expect(isAllowed({ specifier, resolved: null })).toBe(false);
  });

  it('allows a stylesheet, and a module the check covers', () => {
    expect(isAllowed({ specifier: './index.css', resolved: 'app/index.css' })).toBe(true);
    expect(isAllowed({ specifier: '../RoomApp', resolved: 'app/RoomApp.tsx' })).toBe(true);
    expect(
      isAllowed({ specifier: '@/polyfills/temporal', resolved: 'src/polyfills/temporal.ts' }),
    ).toBe(true);
  });

  it("refuses app code, and a path that doesn't resolve", () => {
    expect(
      isAllowed({ specifier: '@/domain/room/roomPath', resolved: 'src/domain/room/roomPath.ts' }),
    ).toBe(false);
    expect(isAllowed({ specifier: './missing', resolved: null })).toBe(false);
  });
});

describe('isAllowedLazily', () => {
  it.each(['app/page.tsx', 'app/RoomApp.tsx', 'instrumentation-client.ts'])(
    'lets %s import RoomApp, and a polyfill loader the check allows',
    (file) => {
      expect(isAllowedLazily(file, { specifier: '../RoomApp', resolved: 'app/RoomApp.tsx' })).toBe(
        true,
      );
      expect(
        isAllowedLazily(file, {
          specifier: '@/polyfills/temporal',
          resolved: 'src/polyfills/temporal.ts',
        }),
      ).toBe(true);
    },
  );

  it.each([
    ['app code', './_room-view/RoomView.root', 'app/r/[room]/_room-view/RoomView.root.tsx'],
    ['another module the check covers', './layout', 'app/layout.tsx'],
    [
      'a module in src/polyfills/ the check leaves out',
      '@/polyfills/helper',
      'src/polyfills/helper.ts',
    ],
    ['a package', 'next/navigation', null],
    ['a path worked out as it runs', '`./${name}`', null],
  ])('refuses %s', (_kind, specifier, resolved) => {
    expect(isAllowedLazily('app/page.tsx', { specifier, resolved })).toBe(false);
  });

  it('lets a polyfill loader import only its own package', () => {
    const file = 'src/polyfills/temporal.ts';

    expect(isAllowedLazily(file, { specifier: 'temporal-polyfill/global', resolved: null })).toBe(
      true,
    );
    expect(isAllowedLazily(file, { specifier: 'temporal-polyfill', resolved: null })).toBe(false);
    expect(isAllowedLazily(file, { specifier: 'dialog-closedby-polyfill', resolved: null })).toBe(
      false,
    );
    expect(
      isAllowedLazily(file, { specifier: '../../app/RoomApp', resolved: 'app/RoomApp.tsx' }),
    ).toBe(false);
  });
});
