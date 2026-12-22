// Links to the restaurant a receipt names: its website, a map of its address, and its phone.

import { z } from 'zod';

// A link is carried as text, never as a `URL`: a `URL` is made here to check an address, to write
// it as a browser reads it, or to build one, and its `href` is what leaves.

/** `text` as the URL parser writes it, or null when it isn't a URL. */
function normalised(text: string): string | null {
  try {
    // `URL.parse` would do without the try, but Safari only has it from 18.
    return new URL(text).href;
  } catch {
    return null;
  }
}

/** The schemes a link a person follows may have. `javascript:` and `data:` aren't among them. */
const LINK_SCHEMES: readonly string[] = ['http:', 'https:', 'tel:'];

function isLinkHref(text: string): boolean {
  return normalised(text) === text && LINK_SCHEMES.some((scheme) => text.startsWith(scheme));
}

/**
 * The address of a link a person can follow, as the text an `<a href>` takes: an `http:`, `https:`
 * or `tel:` URL, written as the URL parser writes it. Make a `URL` of it where its parts are
 * needed.
 */
export const linkHrefSchema = z
  .string()
  .refine(isLinkHref, { error: 'must be an http, https or tel URL, as the URL parser writes it' })
  .brand<'LinkHref'>();

/** A link's address, checked. Only `linkHrefSchema` makes one. */
export type LinkHref = z.infer<typeof linkHrefSchema>;

/**
 * The address of the receipt's website: an `http:` or `https:` URL as written, or a bare domain such as
 * `daenzoal29.com` over https. `null` for anything else a receipt's website line might hold, such as
 * an email address, another scheme, a note, or an IP address, as digits alone, such as `12345`, read.
 */
export function parseWebsiteLink(website: string): LinkHref | null {
  let url: URL;
  try {
    // `URL.parse` would do without the try, but Safari only has it from 18.
    url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  } catch {
    return null;
  }
  // A bare `info@daenzoal29.com` parses with `info` as the username, and a bare `localhost` or a
  // note's first word as a single-label host: neither is a website. Nor is an IP address (#219): an
  // IPv6 host never has a dot, and an IPv4 one is refused below.
  const isWebsite =
    url.hostname.includes('.') &&
    !isIpv4Address(url.hostname) &&
    url.username === '' &&
    url.password === '';
  return isWebsite ? linkHrefSchema.parse(url.href) : null;
}

/**
 * Whether a URL's `hostname` is an IPv4 address. The URL parser reads any host whose last label is
 * a number as one, so `12345` and `1.2.3` do too, and writes each as four numbers.
 */
function isIpv4Address(hostname: string): boolean {
  return /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
}

/** Whether `website` is the website its text links to, with its text trimmed. */
function linksItsText({ text, href }: { readonly text: string; readonly href: LinkHref }): boolean {
  return text === text.trim() && parseWebsiteLink(text) === href;
}

/**
 * The restaurant's website, decoded from the receipt's website line, trimmed, as `parseWebsiteLink`
 * reads it. It keeps the text as written beside its link's address, and encodes back to that text, so a
 * website the receipt prints as `daenzoal29.com` is stored and shown that way.
 */
export const websiteSchema = z.codec(
  z.string(),
  z
    .object({ text: z.string(), href: linkHrefSchema })
    .readonly()
    .refine(linksItsText)
    .brand<'Website'>(),
  {
    decode: (written, payload) => {
      const text = written.trim();
      const href = parseWebsiteLink(text);
      if (href !== null) return { text, href };
      payload.issues.push({
        code: 'custom',
        input: written,
        message: 'must be a website, such as daenzoal29.com or https://daenzoal29.com/menu',
      });
      return z.NEVER;
    },
    encode: (website) => website.text,
  },
);

/** The restaurant's website, with the text the receipt prints it as. Only decoding produces one. */
export type Website = z.infer<typeof websiteSchema>;

/** Whether `phone` is a number someone could dial: trimmed, with at least one digit. */
function isDialable(phone: string): boolean {
  return phone === phone.trim() && /\d/.test(phone);
}

/**
 * The restaurant's phone number, decoded from the receipt's phone line, trimmed, and encoded as that
 * text. It must hold a digit for `phoneLink` to dial, so a note such as `n/a` doesn't decode.
 */
export const phoneSchema = z.codec(
  z.string(),
  z
    .string()
    .refine(isDialable, { error: 'must be a phone number, with at least one digit' })
    .brand<'Phone'>(),
  { decode: (written) => written.trim(), encode: (phone) => phone },
);

/** The restaurant's phone number as printed, with a digit to dial. Only decoding produces one. */
export type Phone = z.infer<typeof phoneSchema>;

/** A Google Maps search for the restaurant, by its name and the address on the receipt. */
export function mapsLink(restaurant: string, address: string): LinkHref {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', `${restaurant} ${address}`);
  return linkHrefSchema.parse(url.href);
}

/** A link that calls the receipt's phone number, keeping only its digits and a leading `+`. */
export function phoneLink(phone: string): LinkHref {
  return linkHrefSchema.parse(new URL(`tel:${phone.replace(/[^\d+]/g, '')}`).href);
}
