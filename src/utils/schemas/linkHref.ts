import { z } from 'zod';

// A link is carried as text, never as a `URL`. A `URL` is made to check an address, to write it as
// a browser reads it, or to build one, and its `href` is what's passed on.

/** `text` as a `URL`, or null when it isn't one. */
function parsed(text: string): URL | null {
  try {
    // `URL.parse` would do without the try, but Safari only has it from 18.
    return new URL(text);
  } catch {
    return null;
  }
}

/**
 * A number to dial: digits, and `+` for a country code. A browser's parser leaves whatever follows
 * `tel:` as it's written, a space or a `<` included, so the form is checked here.
 */
const DIALS = /^tel:[\d+]+$/;

function isLinkHref(text: string): boolean {
  const url = parsed(text);
  // Compared as the parser writes it, so nothing it would drop or rewrite gets by: a tab in the
  // scheme, a backslash for a slash, a host in another form.
  if (url === null || url.href !== text) return false;
  if (url.protocol === 'tel:') return DIALS.test(text);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  // A name before the host can pass for the site: `https://bank.example@evil.example/`.
  return url.username === '' && url.password === '';
}

/**
 * The address of a link a person can follow, as the text an `<a href>` takes: an `http:` or
 * `https:` URL with no user name or password, or a `tel:` number, written as the URL parser writes
 * it. linkHref.readme.md says how to make and use one.
 */
export const linkHrefSchema = z
  // Not `z.url()`, which takes an address written another way and gives it back rewritten.
  .string()
  .refine(isLinkHref, {
    error:
      'must be an http or https URL without a user name, or a tel number, as the URL parser writes it',
  })
  .brand<'LinkHref'>()
  // So a JSON Schema made from it says the text is a URL, as one from `z.url()` does.
  .meta({ format: 'uri' });

/** A link's address, checked. Only `linkHrefSchema` makes one. */
export type LinkHref = z.infer<typeof linkHrefSchema>;
