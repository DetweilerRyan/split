import { describe, expect, it } from 'vitest';
import { resolveImport } from './resolve.ts';

describe('resolveImport', () => {
  const files = new Set([
    'app/RoomApp.tsx',
    'src/polyfills/temporal.ts',
    'src/domain/room/index.ts',
    'app/index.css',
  ]);
  function exists(path: string) {
    return files.has(path);
  }

  it('resolves a relative path from the importing file, adding the extension', () => {
    expect(resolveImport('app/r/[room]/page.tsx', '../../RoomApp', exists)).toBe('app/RoomApp.tsx');
    expect(resolveImport('app/layout.tsx', './index.css', exists)).toBe('app/index.css');
  });

  it('resolves the @/ alias to src/, and a folder to its index', () => {
    expect(resolveImport('app/RoomApp.tsx', '@/polyfills/temporal', exists)).toBe(
      'src/polyfills/temporal.ts',
    );
    expect(resolveImport('app/page.tsx', '@/domain/room', exists)).toBe('src/domain/room/index.ts');
  });

  it('resolves a package, or a path with no file, to nothing', () => {
    expect(resolveImport('app/page.tsx', 'next/navigation', exists)).toBeNull();
    expect(resolveImport('app/page.tsx', './missing', exists)).toBeNull();
  });
});
