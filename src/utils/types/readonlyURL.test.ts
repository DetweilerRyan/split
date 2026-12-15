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

  it('iterates its query', () => {
    const url: ReadonlyURL = new URL('https://example.com/menu?lang=en&page=2');
    const { searchParams } = url;
    const each: (readonly [string, string])[] = [];
    searchParams.forEach((value, key) => each.push([key, value]));
    expect({
      size: searchParams.size,
      each,
      keys: [...searchParams.keys()],
      values: [...searchParams.values()],
      entries: [...searchParams.entries()],
      spread: [...searchParams],
    }).toStrictEqual({
      size: 2,
      each: [
        ['lang', 'en'],
        ['page', '2'],
      ],
      keys: ['lang', 'page'],
      values: ['en', '2'],
      entries: [
        ['lang', 'en'],
        ['page', '2'],
      ],
      spread: [
        ['lang', 'en'],
        ['page', '2'],
      ],
    });
  });

  it('offers no method that changes the query', () => {
    expectTypeOf<keyof ReadonlyURL['searchParams']>().toEqualTypeOf<
      | 'get'
      | 'getAll'
      | 'has'
      | 'toString'
      | 'size'
      | 'forEach'
      | 'keys'
      | 'values'
      | 'entries'
      | typeof Symbol.iterator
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
