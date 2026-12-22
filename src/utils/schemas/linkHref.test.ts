import { describe, expect, it } from 'vitest';

import { linkHrefSchema } from './linkHref';

describe('linkHrefSchema', () => {
  it.each(['https://daenzoal29.com/', 'http://a.example/menu?x=1#top', 'tel:+39065812260'])(
    'takes %j, an address a person can follow, as it is',
    (href) => {
      expect(linkHrefSchema.parse(href)).toBe(href);
    },
  );

  it.each([
    ['another scheme', 'javascript:alert(1)'],
    ['data', 'data:text/html,hello'],
    ['a scheme that only starts like one', 'telnet://a.example/'],
    ['another scheme with one of these inside it', "javascript:alert('http:')"],
    ['text that isn’t a URL', 'daenzoal29.com'],
    ['one the parser would write another way', 'HTTPS://DaEnzoAl29.com'],
    ['one with no path, which the parser adds', 'https://daenzoal29.com'],
    ['one with a space around it', ' https://daenzoal29.com/ '],
  ])('refuses %s', (_, text) => {
    expect(linkHrefSchema.safeParse(text).success).toBe(false);
  });
});
