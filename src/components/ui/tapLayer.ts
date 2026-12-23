// The markers of a layer over the page, which a component puts on it and the page's own watchers read:
// tapGuard.readme.md says what each means.

/**
 * The marker of a layer that covers the page, such as a sheet's panel, from when it opens until it's
 * off the page.
 */
export const COVER = '[data-tap-layer="cover"]';

/** The marker of a layer that appears without the person's action, such as a toast. */
export const NOTICE = '[data-tap-layer="notice"]';
