import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Keeps focus by the list of names as someone else removes the name that has it (#526): focus moves
 * to the heading above the names, or, once no name is left, to what says so. It never moves to the
 * next name, which one more press of Enter would join as. Returns a ref for each of them.
 *
 * It acts as a row leaves the page, which can be later than its person leaves the receipt, and only
 * when what left had focus. The heading counts as a name does, as it goes with the last of them.
 * Focus moves without scrolling, so the page stays where the person is reading.
 *
 * Nothing but a removal moves focus. So when someone joins an empty list whose words have focus, it
 * isn't moved on to the heading that takes their place.
 */
export function useFocusAfterRemoval() {
  const heading = useRef<HTMLHeadingElement>(null);
  const nobodyRef = useRef<HTMLParagraphElement>(null);
  const focusWent = useRef(false);

  // React cleans up a ref just before it takes the element off the page, the last moment the
  // element can still be seen to have focus.
  const nameRef = useCallback(
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's type for a ref on a row takes only the row's own element type.
    (row: HTMLLIElement) => () => {
      if (row.matches(':focus-within')) focusWent.current = true;
    },
    [],
  );
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's type for a ref on a heading takes only the heading's own element type.
  const headingRef = useCallback((shown: HTMLHeadingElement) => {
    heading.current = shown;
    return () => {
      heading.current = null;
      if (shown.matches(':focus')) focusWent.current = true;
    };
  }, []);

  // A layout effect, so focus is back by the list before the page is next painted.
  useLayoutEffect(() => {
    if (!focusWent.current) return;
    focusWent.current = false;
    (heading.current ?? nobodyRef.current)?.focus({ preventScroll: true });
  });

  return { nameRef, headingRef, nobodyRef };
}
