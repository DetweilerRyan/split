import { describe, expect, it } from 'vitest';
import { type Source, isAllowed, isListed, lazyRule } from './rules.ts';

/** The app module at `path`. */
function app(path: string): Source {
  return { kind: 'app', path };
}

/** The package `name`. */
function pkg(name: string): Source {
  return { kind: 'package', name };
}

describe('isListed', () => {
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
    'app/RoomApp.root.tsx',
    'instrumentation-client.ts',
    'instrumentation-client.js',
    'src/instrumentation-client.ts',
    'src/instrumentation-client.js',
    'src/polyfills/temporal.ts',
    'src/polyfills/dialogClosedBy.ts',
  ])('lists %s, which may load before the polyfill', (path) => {
    expect(isListed(path)).toBe(true);
  });

  it.each([
    'app/r/[room]/_room-view/RoomView.root.tsx',
    'app/ingest/_ingest-entry/IngestEntry.tsx',
    'app/r/[room]/_room-view/page.tsx.snap',
    'app/mypage.tsx',
    'src/components/RoomEntry.tsx',
    'src/polyfills/helper.ts',
    'src/env.ts',
    'app/_lib/layout.ts',
    'app/area/_private/page.tsx',
  ])('leaves out %s', (path) => {
    expect(isListed(path)).toBe(false);
  });
});

describe('isAllowed', () => {
  it.each(['next', 'react', 'react-dom', '@swc/helpers'])('allows the package %s', (name) => {
    expect(isAllowed(pkg(name))).toBe(true);
  });

  it.each(['temporal-polyfill', 'zod-temporal', 'zod', 'nextra', 'react-markdown', 'lucide-react'])(
    'refuses the package %s',
    (name) => {
      expect(isAllowed(pkg(name))).toBe(false);
    },
  );

  it('allows a stylesheet, and a listed module', () => {
    expect(isAllowed(app('app/index.css'))).toBe(true);
    expect(isAllowed(app('app/r/[room]/room.module.css'))).toBe(true);
    expect(isAllowed(app('app/RoomApp.root.tsx'))).toBe(true);
    expect(isAllowed(app('src/polyfills/temporal.ts'))).toBe(true);
  });

  it('refuses app code the list leaves out', () => {
    expect(isAllowed(app('src/domain/room/roomPath.ts'))).toBe(false);
    expect(isAllowed(app('app/area/Widget.tsx'))).toBe(false);
  });
});

describe('lazyRule', () => {
  it("stops at RoomApp's next/dynamic entries, the loaders' chunks", () => {
    expect(lazyRule(app('app/RoomApp.root.tsx'), app('app/_feature/Feature.tsx'), true)).toBe(
      'loader',
    );
  });

  it('walks any other import() from RoomApp, the routes or a package', () => {
    expect(lazyRule(app('app/RoomApp.root.tsx'), app('app/_feature/Feature.tsx'), false)).toBe(
      'walked',
    );
    expect(lazyRule(app('app/page.tsx'), app('app/_feature/Feature.tsx'), true)).toBe('walked');
    expect(lazyRule(pkg('next'), pkg('next'), false)).toBe('walked');
  });

  it('lets a polyfill loader import its own package, and refuses anything else', () => {
    const loader = app('src/polyfills/temporal.ts');

    expect(lazyRule(loader, pkg('temporal-polyfill'), false)).toBe('polyfill');
    expect(
      lazyRule(app('src/polyfills/dialogClosedBy.ts'), pkg('dialog-closedby-polyfill'), false),
    ).toBe('polyfill');
    expect(lazyRule(loader, pkg('dialog-closedby-polyfill'), false)).toBe('refused');
    expect(lazyRule(loader, app('app/RoomApp.root.tsx'), false)).toBe('refused');
  });
});
