import { z } from 'zod';

// A link is carried as text, never as a `URL`. A `URL` is made to check an address, to write it as
// a browser reads it, or to build one, and its `href` is what's passed on.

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
 * needed. It says nothing of what follows the scheme: a `tel:` one needn't be a number anyone can
 * dial, and two that a browser opens as one page may be written differently.
 */
export const linkHrefSchema = z
  .string()
  .refine(isLinkHref, { error: 'must be an http, https or tel URL, as the URL parser writes it' })
  .brand<'LinkHref'>();

/** A link's address, checked. Only `linkHrefSchema` makes one. */
export type LinkHref = z.infer<typeof linkHrefSchema>;
