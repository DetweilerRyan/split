import { type ReactNode, Suspense, startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished } from 'vitest';
import { commands, server, userEvent } from 'vitest/browser';

import { createPageRest } from '@/components/ui/page-rest/pageRest';
import {
  SETTLES_MS,
  holdTheScroll,
  scrollEnds,
} from '@/components/ui/page-rest/pageRest.motion.testing';
import {
  liftTheFinger,
  onAPhone,
  putAFingerOn,
} from '@/components/ui/page-rest/pageRest.page.testing';
import { providing } from '@/components/ui/page-rest/pageRest.testing';
import { CallerOfSheet, sheetRises } from '@/components/ui/Sheet.testing';
import {
  animationsWithin,
  recordAnimations,
  viewTransitionsWithin,
} from '@/utils/animations.motion.testing';
import { millisecondsOf, settled, stopsOf, tokenOf } from '@/utils/animations.testing';
import { type Scheduler, createScheduler } from '@/utils/scheduler';
import { fakeScheduler } from '@/utils/scheduler.testing';

import {
  GuestList,
  fades,
  guests,
  manyGuests,
  moves,
  opening,
  renderList,
} from './useDeferredUntilRest.testing';

// What only a browser shows of a list `useDeferredUntilRest` gives its rows: that each kind of
// change plays, that the place someone is reading keeps still, and that the real page holds a change
// back.
// When a change shows is in internal/shownItems.test.ts, and what counts as at rest in
// pageRest.browser.test.ts.

/** A list on the page as the app has it: following the real page, on real time unless told not. */
function renderRealList(
  first: Parameters<typeof renderList>[0],
  {
    scheduler = createScheduler(window),
    ...rest
  }: Omit<Parameters<typeof renderList>[1], 'wrapper'> & {
    readonly scheduler?: Scheduler | undefined;
  } = {},
) {
  const pageRest = createPageRest(document, scheduler);
  return renderList(first, { wrapper: providing(pageRest), ...rest });
}

/** Presses the mouse on the page, or lets it go, as an event the page hears before this returns. */
function mouse(type: 'pointerdown' | 'pointerup') {
  document.body.dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0 }),
  );
}

describe('a change to who’s listed', () => {
  it('fades in who’s added, and slides the rows below down', async () => {
    const { rowOf, show } = await renderRealList(guests('Alice', 'Bob', 'Dana'));

    const played = animationsWithin(SETTLES_MS);
    show(guests('Alice', 'Bob', 'Carol', 'Dana'));

    expect(fades(await played)).toStrictEqual(['list-row-fade-in']);
    expect(
      moves(await played).map(({ duration, easing }) => ({ duration, stops: stopsOf(easing) })),
    ).toStrictEqual([
      {
        duration: millisecondsOf('--duration-spring-default-spatial'),
        stops: stopsOf(tokenOf('--ease-spring-default-spatial')),
      },
    ]);
    await expect.element(rowOf('Carol')).toBeVisible();
  });

  it('fades out who’s removed, and slides the rows below up at once', async () => {
    const { listed, topOf, show } = await renderRealList(guests('Alice', 'Bob', 'Carol'));
    const bobsTop = topOf('Bob');

    const played = animationsWithin(SETTLES_MS);
    show(guests('Alice', 'Carol'));

    expect(fades(await played)).toStrictEqual(['list-row-fade-out']);
    expect(moves(await played)).toHaveLength(1);
    expect(listed()).toStrictEqual(['Alice', 'Carol']);
    expect(topOf('Carol')).toBe(bobsTop);
  });

  it('plays as one when some come and others go at once', async () => {
    const { listed, show } = await renderRealList(guests('Alice', 'Bob', 'Carol'));

    const played = animationsWithin(SETTLES_MS);
    const transitions = viewTransitionsWithin(SETTLES_MS);
    show(guests('Dana', 'Alice', 'Carol', 'Eve'));

    expect(fades(await played).toSorted()).toStrictEqual([
      'list-row-fade-in',
      'list-row-fade-in',
      'list-row-fade-out',
    ]);
    expect(await transitions).toBe(1);
    expect(listed()).toStrictEqual(['Dana', 'Alice', 'Carol', 'Eve']);
  });

  it('starts no view transition as only what a row says changes', async () => {
    const { rowOf, show } = await renderRealList(guests('Alice', 'Bob'));

    const played = animationsWithin(SETTLES_MS);
    const transitions = viewTransitionsWithin(SETTLES_MS);
    show([{ id: 'Alice', owes: '$5' }, ...guests('Bob')]);

    await expect.element(rowOf('Alice')).toHaveTextContent('Alice owes $5');
    expect(await played).toStrictEqual([]);
    expect(await transitions).toBe(0);
  });

  it('under reduced motion fades who’s added in, fast, and moves the rows below at once', async () => {
    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    const { show } = await renderRealList(guests('Alice', 'Bob'));

    const played = animationsWithin(SETTLES_MS);
    show(guests('Alice', 'Carol', 'Bob'));

    const fadeIn = (await played).find(({ name }) => name === 'list-row-fade-in');
    expect(fadeIn?.duration).toBe(millisecondsOf('--duration-spring-fast-effects'));
    expect(fadeIn?.duration).toBeLessThanOrEqual(150);
    expect(moves(await played).map(({ duration }) => duration)).toStrictEqual([0]);
  });
});

describe('a list’s first appearance', () => {
  /** What the list reads with Alice and Bob on it. */
  const BOTH = 'Who’s hereAlice owes $0Bob owes $0';

  /**
   * A list that first shows as each test says, on a React root of the test's own, as the app has:
   * `render`, from vitest-browser-react, waits for what's suspended.
   */
  function stage() {
    const place = document.createElement('div');
    document.body.append(place);
    const root = createRoot(place);
    onTestFinished(() => {
      root.unmount();
      place.remove();
    });
    const Rest = providing(createPageRest(document, createScheduler(window)));
    const list = <GuestList guests={guests('Alice', 'Bob')} onTap={() => {}} />;
    const { Opening, open } = opening();
    return {
      list,
      /** The list behind a Suspense boundary, until `open`. */
      suspended: (
        <Suspense fallback={<p>Opening</p>}>
          <Opening>{list}</Opening>
        </Suspense>
      ),
      open,
      put: (content: ReactNode) => root.render(<Rest>{content}</Rest>),
      text: () => place.textContent,
    };
  }

  it('plays nothing as the page first mounts', async () => {
    const { list, put, text } = stage();
    const played = animationsWithin(SETTLES_MS);
    put(list);
    expect(await played).toStrictEqual([]);
    expect(text()).toBe(BOTH);
  });

  it('plays nothing as it takes the place of something else, in a transition or not', async () => {
    const { list, put, text } = stage();
    put(<p>Opening</p>);
    await expect.poll(text, { message: 'The page never opened.' }).toBe('Opening');
    const played = animationsWithin(3 * SETTLES_MS);
    put(list);
    await expect.poll(text, { message: 'The list never showed.' }).toBe(BOTH);
    put(<p>Opening</p>);
    await expect.poll(text, { message: 'The list never left.' }).toBe('Opening');
    startTransition(() => put(list));
    expect(await played).toStrictEqual([]);
    expect(text()).toBe(BOTH);
  });

  it('plays nothing as a Suspense boundary reveals it', async () => {
    const { suspended, open, put, text } = stage();
    put(suspended);
    await expect.poll(text, { message: 'The boundary never showed its fallback.' }).toBe('Opening');
    const played = animationsWithin(2 * SETTLES_MS);
    open();
    expect(await played).toStrictEqual([]);
    expect(text()).toBe(BOTH);
  });
});

describe('a press that lands as a change plays', () => {
  it('lets a change the browser is about to play go on playing', async () => {
    const { screen, listed, show } = await renderRealList(guests('Alice', 'Bob'));
    // The press lands as the view transition changes the page, before the browser plays it.
    let landed: 'mid-transition' | 'too soon' | 'never' = 'never';
    const changing = new MutationObserver(() => {
      changing.disconnect();
      landed = document.activeViewTransition === null ? 'too soon' : 'mid-transition';
      mouse('pointerdown');
    });
    changing.observe(screen.container, { childList: true, subtree: true });
    onTestFinished(() => {
      changing.disconnect();
      mouse('pointerup');
    });

    const played = animationsWithin(SETTLES_MS);
    const transitions = viewTransitionsWithin(SETTLES_MS);
    show(guests('Alice', 'Carol', 'Bob'));

    expect(fades(await played)).toStrictEqual(['list-row-fade-in']);
    expect(moves(await played)).toHaveLength(1);
    expect(await transitions).toBe(1);
    expect(landed).toBe('mid-transition');
    expect(listed()).toStrictEqual(['Alice', 'Carol', 'Bob']);
  });

  it('holds back a change waiting for the one playing, and plays it once the press lifts', async () => {
    const { rowOf, listed, show } = await renderRealList(guests('Alice', 'Bob'));
    const recording = recordAnimations();
    show(guests('Alice', 'Bob', 'Carol'));
    await expect.element(rowOf('Carol')).toBeInTheDocument();
    // Holds the first change as it plays, until the press lands on the second, already due.
    function playing() {
      return document.getAnimations().filter(({ playState }) => playState === 'running');
    }
    await expect
      .poll(() => playing().length, { message: 'Carol’s row never started to fade in.' })
      .toBeGreaterThan(0);
    const held = playing();
    held.forEach((animation) => animation.pause());
    show([...guests('Dana', 'Alice', 'Bob'), { id: 'Carol', owes: '$5' }]);
    await expect.element(rowOf('Carol')).toHaveTextContent('Carol owes $5');
    mouse('pointerdown');
    held.forEach((animation) => animation.play());

    await animationsWithin(SETTLES_MS);
    expect(listed()).toStrictEqual(['Alice', 'Bob', 'Carol']);
    mouse('pointerup');

    await expect.poll(listed).toStrictEqual(['Dana', 'Alice', 'Bob', 'Carol']);
    await settled();
    expect(fades(recording.stop())).toStrictEqual(['list-row-fade-in', 'list-row-fade-in']);
  });
});

describe('on a page someone is using', () => {
  it('waits for the page’s scroll to end', async () => {
    await onAPhone();
    // Its clock stands still, so only the browser ends the scroll, however slow the machine.
    const { listed, show } = await renderRealList(manyGuests(), { scheduler: fakeScheduler() });
    const scroll = holdTheScroll(100);
    await scroll.held();
    const recording = recordAnimations();

    show(manyGuests('Guest 4'));
    expect(await animationsWithin(SETTLES_MS)).toStrictEqual([]);
    expect(listed()).toContain('Guest 4');
    const endedAt = await scroll.letGo(100);

    await expect
      .poll(listed, {
        message: 'Guest 4 never went, though the scroll had ended: the list still waits for it.',
      })
      .not.toContain('Guest 4');
    await settled();
    const slides = moves(recording.stop());
    expect(slides.length).toBeGreaterThan(0);
    expect(slides.filter(({ at }) => at < endedAt)).toStrictEqual([]);
  });

  // Either leaves the page shorter than where it's scrolled to, so its last `scroll` event comes
  // after the browser has said the scroll ended, and nothing comes after that.
  it.each([
    [
      'what’s above it goes',
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element, which it changes.
      (list: HTMLElement) => {
        list.style.paddingTop = '0';
      },
    ],
    [
      'it’s hidden, as the room is behind another page, and shown again',
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element, which it changes.
      (list: HTMLElement) => {
        list.hidden = true;
      },
    ],
  ])('shows later changes though the page was scrolling as %s', async (_, cutShort) => {
    await onAPhone();
    const { screen, listed, show } = await renderRealList(manyGuests());
    screen.container.style.paddingTop = '2000px';
    const jumped = scrollEnds();
    window.scrollTo({ top: 1800, behavior: 'instant' });
    await jumped;
    // Counts, and reads nothing: laying the page out here would turn WebKit's scroll anchoring off.
    let heard = 0;
    function scrolled() {
      if (heard === 0) cutShort(screen.container);
      heard += 1;
    }
    document.addEventListener('scroll', scrolled);
    onTestFinished(() => document.removeEventListener('scroll', scrolled));
    // Each browser loses the end of one kind of scroll here, and not of the other.
    if (server.browser === 'webkit') window.scrollBy({ top: 200, behavior: 'smooth' });
    else await userEvent.wheel(document.body, { delta: { y: 200 } });
    await expect
      .poll(() => heard > 1 && window.scrollY < 1000, {
        message: 'The page never said it came back within its new end.',
      })
      .toBe(true);
    screen.container.hidden = false;

    show([...manyGuests(), ...guests('Alice')]);

    await expect
      .poll(listed, {
        timeout: 3000,
        message: 'Alice never came: the list still waits for the scroll to end.',
      })
      .toContain('Alice');
  });

  // Not in WebKit: it holds a finger down through `cdp()`, which only Chromium has, and Playwright's
  // WebKit can only tap.
  it.skipIf(server.browser === 'webkit')('waits for a finger to lift', async () => {
    const { rowOf, listed, show } = await renderRealList(guests('Alice', 'Bob', 'Carol'));
    const finger = await putAFingerOn(rowOf('Bob'));

    show(guests('Alice', 'Carol'));
    expect(await animationsWithin(SETTLES_MS)).toStrictEqual([]);
    expect(listed()).toStrictEqual(['Alice', 'Bob', 'Carol']);
    const played = animationsWithin(SETTLES_MS);
    await liftTheFinger(finger);

    expect(fades(await played)).toStrictEqual(['list-row-fade-out']);
    expect(listed()).toStrictEqual(['Alice', 'Carol']);
  });

  it('waits for a sheet to slide away and go', async () => {
    let gone = false;
    const risen = sheetRises({ scheduler: createScheduler(window) });
    const { screen, listed, show } = await renderRealList(guests('Alice', 'Bob', 'Carol'), {
      beside: (
        <CallerOfSheet
          title="Remove Bob?"
          applies="nothing"
          onClose={() => show(guests('Alice', 'Carol'))}
          onGone={() => {
            gone = true;
          }}
        >
          <p>Bob’s claims go too.</p>
        </CallerOfSheet>
      ),
    });
    await risen;
    const early: boolean[] = [];
    const looking = new MutationObserver(() => early.push(!gone && listed().length === 2));
    looking.observe(screen.container, { childList: true, subtree: true });
    onTestFinished(() => looking.disconnect());

    // Closing the sheet removes Bob, as the tap that confirms it does.
    const recording = recordAnimations();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    await expect.poll(listed).toStrictEqual(['Alice', 'Carol']);
    await settled();
    expect(early).not.toContain(true);
    expect(fades(recording.stop())).toStrictEqual(['list-row-fade-out']);
  });
});

describe('the place someone is reading', () => {
  /** The list scrolled so `Guest 4` is at the top of the screen, smoothly at the last. */
  async function readingGuest4() {
    await onAPhone();
    const list = await renderRealList(manyGuests());
    const jumped = scrollEnds();
    list.rowOf('Guest 4').element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await jumped;
    // In WebKit, laying the page out while it sends a `scroll` event turns its scroll anchoring off
    // for good (#416), so what follows needs a scroll the list has heard.
    const ended = scrollEnds();
    window.scrollBy({ top: -40, behavior: 'smooth' });
    await ended;
    return { ...list, readingTop: list.topOf('Guest 4') };
  }

  it('stays still as a row comes above the screen', async () => {
    const { rowOf, topOf, show, readingTop } = await readingGuest4();
    const [first, ...rest] = manyGuests();

    show([...(first === undefined ? [] : [first]), ...guests('Alice'), ...rest]);

    await expect.element(rowOf('Alice')).toBeInTheDocument();
    await settled();
    expect(topOf('Guest 4')).toBe(readingTop);
  });

  it('stays still as a row goes above the screen', async () => {
    const { listed, topOf, show, readingTop } = await readingGuest4();

    show(manyGuests('Guest 2'));

    await expect
      .poll(listed, { message: 'Guest 2 never went, though the scroll had ended.' })
      .not.toContain('Guest 2');
    await settled();
    expect(topOf('Guest 4')).toBe(readingTop);
  });

  it('leaves later changes free to show once a row’s going has shortened the page at its end', async () => {
    await onAPhone();
    const { listed, show } = await renderRealList(manyGuests());
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    show(manyGuests('Guest 13', 'Guest 14'));
    await expect
      .poll(listed, { message: 'Guests 13 and 14 never went, though the page was at rest.' })
      .toHaveLength(12);
    await settled();

    show(manyGuests('Guest 12', 'Guest 13', 'Guest 14'));

    await expect
      .poll(listed, {
        message:
          'Guest 12 never went: the list still waits for the scroll the shorter page made to end.',
      })
      .toHaveLength(11);
  });
});
