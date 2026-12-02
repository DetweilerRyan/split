// Links to the restaurant a receipt names: its website, a map of its address, and its phone.
import { z } from 'zod';
import type { ReadonlyURL } from '@/utils/types/readonlyURL';

/**
 * The receipt's website as a link: an `http:` or `https:` URL as written, or a bare domain such as
 * `daenzoal29.com` over https. `null` for anything else a receipt's website line might hold, such as
 * an email address, another scheme, a note, or an IP address, which a phone number's digits read as.
 */
export function parseWebsiteLink(website: string): ReadonlyURL | null {
  let url: URL;
  try {
    // `URL.parse` would do without the try, but Safari only has it from 18.
    url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  } catch {
    return null;
  }
  // A bare `info@daenzoal29.com` parses with `info` as the username, and a bare `localhost` or a
  // note's first word as a single-label host: neither is a website. Nor is an IP address (#219).
  const isWebsite =
    url.hostname.includes('.') &&
    !isIpAddress(url.hostname) &&
    url.username === '' &&
    url.password === '';
  return isWebsite ? url : null;
}

/**
 * Whether a URL's `hostname` is an IP address. The URL parser reads any host whose last label is a
 * number as IPv4, so `12345` and `1.2.3` read as one too, and writes each as four numbers. It writes
 * an IPv6 address in brackets.
 */
function isIpAddress(hostname: string): boolean {
  return hostname.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
}

/** Whether `website` is the website its text links to, with its text trimmed. */
function linksItsText({
  text,
  url,
}: {
  readonly text: string;
  readonly url: ReadonlyURL;
}): boolean {
  return text === text.trim() && parseWebsiteLink(text)?.href === url.href;
}

/**
 * The restaurant's website, decoded from the receipt's website line, trimmed, as `parseWebsiteLink`
 * reads it. It keeps the text as written beside its URL, and encodes back to that text, so a
 * website the receipt prints as `daenzoal29.com` is stored and shown that way.
 */
export const websiteSchema = z.codec(
  z.string(),
  z
    .object({
      text: z.string(),
      url: z.custom<ReadonlyURL>((url) => url instanceof URL),
    })
    .readonly()
    .refine(linksItsText)
    .brand<'Website'>(),
  {
    decode: (written, payload) => {
      const text = written.trim();
      const url = parseWebsiteLink(text);
      if (url !== null) return { text, url };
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
export function mapsLink(restaurant: string, address: string): ReadonlyURL {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', `${restaurant} ${address}`);
  return url;
}

/** A link that calls the receipt's phone number, keeping only its digits and a leading `+`. */
export function phoneLink(phone: string): ReadonlyURL {
  return new URL(`tel:${phone.replace(/[^\d+]/g, '')}`);
}
