import { describe, expect, it } from 'vitest';

import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';

import {
  linkHrefSchema,
  mapsLink,
  parseWebsiteLink,
  phoneLink,
  phoneSchema,
  websiteSchema,
} from './restaurantLinks';

describe('parseWebsiteLink', () => {
  it('links a bare domain over https', () => {
    expect(parseWebsiteLink('daenzoal29.com')).toBe('https://daenzoal29.com/');
    expect(parseWebsiteLink('daenzoal29.com/menu')).toBe('https://daenzoal29.com/menu');
  });

  it('links an http or https URL as written', () => {
    expect(parseWebsiteLink('http://daenzoal29.com/menu')).toBe('http://daenzoal29.com/menu');
    expect(parseWebsiteLink('HTTPS://DaEnzoAl29.com')).toBe('https://daenzoal29.com/');
  });

  it.each([
    ['an email address', 'info@daenzoal29.com'],
    ['a URL with a username', 'https://info@daenzoal29.com'],
    ['a mailto link', 'mailto:info@daenzoal29.com'],
    ['a script', 'javascript:alert(1)'],
    ['a note', 'Ask at the till'],
    ['a host with no dot', 'localhost'],
  ])('links nothing for %s', (_kind, website) => {
    expect(parseWebsiteLink(website)).toBeNull();
  });

  // The URL parser reads a host whose last label is a number as an IPv4 address, so `12345` would
  // link to https://0.0.48.57/. A receipt's website is never an IP address, as the owner chose (#219).
  it.each([
    ['digits alone, as a phone number is', '12345'],
    ['digits after an @', '@123'],
    ['a shortened IPv4 address', '1.2.3'],
    ['a hexadecimal IPv4 address', '0x7f.1'],
    ['an IPv4 address', '192.168.0.1'],
    ['an IPv4 address in a URL', 'https://192.168.0.1/menu'],
    ['an IPv6 address', 'http://[::1]/'],
  ])('links nothing for %s, which names an IP address', (_kind, website) => {
    expect(parseWebsiteLink(website)).toBeNull();
  });

  it.each([
    ['an international domain', 'café.com', 'https://xn--caf-dma.com/'],
    ['a domain whose name is digits', '123.com', 'https://123.com/'],
    ['a domain whose name reads as a number', '1e3.com', 'https://1e3.com/'],
  ])('links %s, which names no IP address', (_kind, website, href) => {
    expect(parseWebsiteLink(website)).toBe(href);
  });
});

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
    ['text that isn’t a URL', 'daenzoal29.com'],
    ['one the parser would write another way', 'HTTPS://DaEnzoAl29.com'],
    ['one with no path, which the parser adds', 'https://daenzoal29.com'],
    ['one with a space around it', ' https://daenzoal29.com/ '],
  ])('refuses %s', (_, text) => {
    expect(linkHrefSchema.safeParse(text).success).toBe(false);
  });
});

describe('mapsLink', () => {
  it('searches Google Maps for the restaurant at its address', () => {
    expect(mapsLink('Trattoria Da Enzo', 'Via dei Vascellari 29, Rome')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Trattoria+Da+Enzo+Via+dei+Vascellari+29%2C+Rome',
    );
  });
});

describe('phoneLink', () => {
  it('calls the number with only its digits and its leading +', () => {
    expect(phoneLink('+39 06 581 2260')).toBe('tel:+39065812260');
    expect(phoneLink('(06) 581-2260')).toBe('tel:065812260');
  });
});

describe('websiteSchema', () => {
  it('decodes a bare domain as its text, linked over https', () => {
    const website = websiteSchema.decode('daenzoal29.com');
    expect({ text: website.text, href: website.href }).toStrictEqual({
      text: 'daenzoal29.com',
      href: 'https://daenzoal29.com/',
    });
  });

  it('trims the text it keeps', () => {
    const website = websiteSchema.decode('  HTTP://DaEnzoAl29.com/menu \n');
    expect({ text: website.text, href: website.href }).toStrictEqual({
      text: 'HTTP://DaEnzoAl29.com/menu',
      href: 'http://daenzoal29.com/menu',
    });
  });

  it.each([
    'info@daenzoal29.com',
    'mailto:info@daenzoal29.com',
    'Ask at the till',
    'localhost',
    '12345',
    '',
  ])('refuses %j, which parseWebsiteLink links nothing for', (text) => {
    expect(websiteSchema.safeDecode(text).error?.issues[0]?.message).toBe(
      'must be a website, such as daenzoal29.com or https://daenzoal29.com/menu',
    );
  });

  it('encodes a website as the text it was written as', () => {
    expect(websiteSchema.encode(websiteSchema.decode(' daenzoal29.com/menu '))).toBe(
      'daenzoal29.com/menu',
    );
  });

  it('refuses to encode a website whose address is not the one its text links to', () => {
    const { href } = websiteSchema.decode('daenzoal29.com');
    const other = websiteSchema.decode('example.com');
    expect(() => websiteSchema.encode({ ...other, href })).toThrow();
  });

  it('keeps a website line that does not decode as it was written', () => {
    expect(parsedFieldGenericSchema(websiteSchema).parse('info@daenzoal29.com')).toStrictEqual({
      kind: 'invalid',
      raw: 'info@daenzoal29.com',
    });
  });
});

describe('phoneSchema', () => {
  it.each([
    ['+39 06 581 2260', '+39 06 581 2260'],
    [' (06) 581-2260\n', '(06) 581-2260'],
    ['Tel. 112', 'Tel. 112'],
  ])('decodes %j as the trimmed number %j', (text, phone) => {
    expect(phoneSchema.decode(text)).toBe(phone);
  });

  it.each(['', '   ', 'n/a', 'ask the waiter', '+'])(
    'refuses %j, which holds no digit to dial',
    (text) => {
      expect(phoneSchema.safeDecode(text).error?.issues[0]?.message).toBe(
        'must be a phone number, with at least one digit',
      );
    },
  );

  it('encodes a phone number as its text', () => {
    expect(phoneSchema.encode(phoneSchema.decode(' 06 581 2260 '))).toBe('06 581 2260');
  });

  it('keeps a phone line that does not decode as it was written', () => {
    expect(parsedFieldGenericSchema(phoneSchema).parse('n/a')).toStrictEqual({
      kind: 'invalid',
      raw: 'n/a',
    });
  });
});
