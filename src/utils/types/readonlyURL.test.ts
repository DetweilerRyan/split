import { describe, expect, expectTypeOf, it } from 'vitest';
import type { ReadonlyURL } from './readonlyURL';

describe('ReadonlyURL', () => {
  it('holds a real URL, and reads its parts and its query', () => {
    const url: ReadonlyURL = new URL('https://example.com/menu?lang=en&lang=it');
    expect(url.hostname).toBe('example.com');
    expect(url.searchParams.get('lang')).toBe('en');
    expect(url.searchParams.getAll('lang')).toStrictEqual(['en', 'it']);
    expect(url.searchParams.has('page')).toBe(false);
    expect(url.searchParams.toString()).toBe('lang=en&lang=it');
  });

  it('offers no method that changes the query', () => {
    expectTypeOf<keyof ReadonlyURL['searchParams']>().toEqualTypeOf<
      'get' | 'getAll' | 'has' | 'toString'
    >();
  });

  it('refuses an assignment to its parts', () => {
    function rename(url: ReadonlyURL) {
      // @ts-expect-error -- every part of a ReadonlyURL is readonly.
      url.hostname = 'example.org';
    }
    expectTypeOf(rename).toBeFunction();
  });
});
