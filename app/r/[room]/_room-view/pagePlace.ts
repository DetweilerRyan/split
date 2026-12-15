// Where the page was, so the room comes back to it (#404). The room's composition root calls
// `createPagePlace` with `window` and `document`, and passes what it makes to `RoomView`.

/** What had focus, as far as the room gives it back: an element, which may since have gone. */
export type Focusable = {
  readonly isConnected: boolean;
  readonly focus: () => void;
};

/** Where the page is scrolled to, and what has focus, as `save` found it. */
export type PagePlace = {
  readonly scrollY: number;
  readonly focused: Focusable | null;
};

/** What the room does with the page's place: keep it, come back to it, or start at the top. */
export type PagePlaces = {
  readonly save: () => PagePlace;
  /**
   * Gives focus back to what had it, when that's still on the page, or else to the first control in
   * `fallback`, and scrolls back to where the page was, at once.
   */
  readonly restore: (place: PagePlace, fallback: Container | null) => void;
  /** Scrolls to the top of the page, at once. */
  readonly toTop: () => void;
};

/** An element whose first control takes focus when what had it has gone. */
export type Container = { readonly querySelector: (selectors: string) => object | null };

/** What `createPagePlace` reads of the browser: the window's scrolling, and the document's focus. */
export type PageWindow = {
  readonly window: {
    readonly scrollY: number;
    readonly scrollTo: (options: { readonly top: number; readonly behavior: 'instant' }) => void;
  };
  readonly document: { readonly activeElement: object | null };
};

/** Keeps and restores the place of `page`'s window and document. */
export function createPagePlace(page: PageWindow): PagePlaces {
  // At once, not smoothly, as the page has just changed under the person: the page's
  // `scroll-behavior` would otherwise animate it.
  function scrollTo(top: number) {
    page.window.scrollTo({ top, behavior: 'instant' });
  }
  return {
    save: () => {
      const focused = page.document.activeElement;
      return { scrollY: page.window.scrollY, focused: isFocusable(focused) ? focused : null };
    },
    restore: ({ scrollY, focused }, fallback) => {
      const target = focused?.isConnected === true ? focused : firstControlIn(fallback);
      target?.focus();
      scrollTo(scrollY);
    },
    toTop: () => scrollTo(0),
  };
}

/** Whether `element` can take focus, as an HTML or SVG element can. */
function isFocusable(element: object | null): element is Focusable {
  return element !== null && 'focus' in element && 'isConnected' in element;
}

/** The first button or link in `container`, or `null` for none. */
function firstControlIn(container: Container | null): Focusable | null {
  const control = container?.querySelector('button, a[href]') ?? null;
  return isFocusable(control) ? control : null;
}
