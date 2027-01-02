import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Keeps focus by the list of names when someone else's change takes away what has it (#526). Focus
 * moves to the heading above the names, or, with no name left, to what says so. It never moves to
 * the next name, which one more press of Enter would join as. Put `nameRef` on each name's row, and
 * `landingRef` on the heading and on what an empty list says, whichever of them shows.
 *
 * It acts only when what leaves the page has focus: a name's row, the heading as the last name goes,
 * or what an empty list says as someone joins. A row can leave later than its person leaves the
 * receipt, and keeps focus until then. Focus moves without scrolling, so the page stays where the
 * person is reading.
 */
export function useFocusKeptByNames() {
  const landing = useRef<HTMLHeadingElement | HTMLParagraphElement>(null);
  const focusWent = useRef(false);

  // React cleans up a ref just before it takes the element off the page, the last moment the
  // element can still be seen to have focus. Both cleanups ask for the active element, since
  // `:focus` matches nothing while the page is behind another tab or window. No test here shows
  // that: Playwright has every page act as if it's in front.
  const nameRef = useCallback(
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's type for a ref on a row takes only the row's own element type.
    (row: HTMLLIElement) => () => {
      if (row.contains(row.ownerDocument.activeElement)) focusWent.current = true;
    },
    [],
  );
  // As one landing replaces the other, React cleans up the old one's ref before it sets the new.
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's type for a ref takes only the element's own type.
  const landingRef = useCallback((shown: HTMLHeadingElement | HTMLParagraphElement) => {
    landing.current = shown;
    return () => {
      landing.current = null;
      if (shown === shown.ownerDocument.activeElement) focusWent.current = true;
    };
  }, []);

  // A layout effect, so focus is back by the list before the page is next painted.
  useLayoutEffect(() => {
    if (!focusWent.current) return;
    focusWent.current = false;
    landing.current?.focus({ preventScroll: true });
  });

  return { nameRef, landingRef };
}
