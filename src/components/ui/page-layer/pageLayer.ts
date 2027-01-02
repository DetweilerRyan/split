// What marks a layer over the page. A component puts a marker on its layer, and code that watches
// the page finds it by one of these selectors. README.md beside it says what each marker means, and
// what to put it on.

/** A layer that covers the page, such as a sheet's panel, until it's off the page. */
export const COVER = '[data-page-layer="cover"]';

/** A layer that appears without the person's action, such as a toast. */
export const NOTICE = '[data-page-layer="notice"]';
