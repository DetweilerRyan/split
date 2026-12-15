// What a motion test reads of the animations a page plays, as the person sees them. A view
// transition's animations are on the page's pseudo-elements, which no event announces, so they're
// read from the page itself.

/**
 * An animation the page played: its keyframes' name, or for a CSS transition the property it
 * moves; how long it lasted, how it eased, and when the page first played it, on
 * `performance.now()`'s clock.
 */
export type Played = {
  readonly name: string;
  readonly duration: number;
  readonly easing: string;
  readonly at: number;
};

/**
 * What `animation` plays, if it's a CSS animation or a CSS transition, read at `at`. The page's
 * stylesheet plays nothing else: an animation a script starts, through `element.animate`, isn't
 * recorded.
 */
function playedOf(animation: Readonly<Animation>, at: number): Played | undefined {
  const { effect } = animation;
  if (!(effect instanceof KeyframeEffect)) return undefined;
  const duration = Number(effect.getTiming().duration);
  if (animation instanceof CSSAnimation) {
    // A CSS animation's timing function eases each of its keyframes, not the whole effect.
    const easing = String(effect.getKeyframes()[0]?.easing);
    return { name: animation.animationName, duration, easing, at };
  }
  if (animation instanceof CSSTransition) {
    // A CSS transition's timing function eases the whole effect.
    const easing = String(effect.getTiming().easing);
    return { name: animation.transitionProperty, duration, easing, at };
  }
  return undefined;
}

/**
 * Every CSS animation and CSS transition the page plays from now until `ms` have passed, each
 * once, read at every frame: anywhere on the page, or given `on`, only on that element and inside
 * it. Start it before the change that may animate, so the first frame isn't missed. A view
 * transition's animations are on the page's pseudo-elements, which no event announces. A recording
 * given `on` misses them, since they're on the document's pseudo-elements, not inside `on`: don't
 * narrow a test of a view transition.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `on` is a DOM element, which no readonly type describes; it's only read.
export function animationsWithin(ms: number, on?: Element): Promise<readonly Played[]> {
  const played = new Map<Animation, Played>();
  const until = performance.now() + ms;
  return new Promise((resolve) => {
    function look() {
      for (const animation of on?.getAnimations({ subtree: true }) ?? document.getAnimations()) {
        const seen = played.has(animation) ? undefined : playedOf(animation, performance.now());
        if (seen !== undefined) played.set(animation, seen);
      }
      if (performance.now() < until) requestAnimationFrame(look);
      else resolve([...played.values()]);
    }
    requestAnimationFrame(look);
  });
}
