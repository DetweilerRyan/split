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
    ['one with a tab inside it', 'https://daenzoal\t29.com/'],
    ['a scheme with a tab in it, which the parser drops', 'java\tscript:alert(1)'],
    ['backslashes for slashes', String.raw`https:\\daenzoal29.com\menu`],
    ['one slash, or none, after the scheme', 'https:/daenzoal29.com/'],
    ['a host in full-width letters', 'https://ｄａｅｎｚｏａｌ２９.com/'],
    ['a host as a number in another base', 'https://0x7f.0.0.1/'],
    ['a port that’s the scheme’s own', 'https://daenzoal29.com:443/'],
    ['a name before the host, which can pass for the site', 'https://bank.example@evil.example/'],
    ['a user name and password', 'https://ana:secret@daenzoal29.com/'],
    ['a password with no user name', 'https://:secret@daenzoal29.com/'],
    ['a tel address that’s no number', 'tel:1"><script>'],
    ['a tel address with a space', 'tel:06 581'],
    ['a tel address with a host', 'tel://daenzoal29.com/'],
    ['a tel address with nothing to dial', 'tel:'],
    ['a blob', 'blob:https://daenzoal29.com/1'],
  ])('refuses %s', (_, text) => {
    expect(linkHrefSchema.safeParse(text).success).toBe(false);
  });
});
