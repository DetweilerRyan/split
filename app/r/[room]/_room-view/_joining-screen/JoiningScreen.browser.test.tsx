import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { type Locator, page, userEvent } from 'vitest/browser';

import { fakePageRest } from '@/components/ui/page-rest/pageRest.testing';
import { roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { participantNamed } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { fakeViewerLocale } from '../viewerLocale.testing';
import { type JoiningRoom, JoiningScreen } from './JoiningScreen';

const receipt = {
  title: 'Trattoria Luigi',
  mealType: 'Late dinner',
  purchasedAt: roomMetaSchema.parse({ purchasedAt: '2026-03-06T21:45' }).purchasedAt,
};
const alice = participantNamed('Alice', 0);
const bob = participantNamed('Bob', 1);
/** How long the refusal stays empty before it's said, as a test sets it. */
const REFUSAL_GAP_MS = 100;
/** How long opening waits before showing its progress, as a test sets it. */
const PROGRESS_AFTER_MS = 400;
/**
 * How long a saved copy waits for the room before its names show, saying the receipt can't be
 * reached, as a test sets it.
 */
const OFFLINE_AFTER_MS = 5000;
/** How long reconnecting must last before the screen says so, as a test sets it. */
const STATUS_SETTLES_MS = 2000;

const online: JoiningRoom = {
  status: 'online',
  receipt,
  people: [alice, bob],
  hereNow: [alice.id],
};

async function renderScreen(room: JoiningRoom = online, rememberedName: string | null = null) {
  const handlers = { onJoinAs: vi.fn(), onJoinWithNewName: vi.fn() };
  // It stands still until a test lets the refusal's gap pass.
  const scheduler = fakeScheduler();
  const pageRest = fakePageRest();
  const { wrapper } = fakeViewerLocale({ within: pageRest.wrapper });
  /** The screen showing `shown`, with the same handlers, scheduler and config each time. */
  function screenOf(shown: JoiningRoom) {
    return (
      <JoiningScreen
        room={shown}
        rememberedName={rememberedName}
        {...handlers}
        scheduler={scheduler}
        config={{
          refusalGapMs: REFUSAL_GAP_MS,
          progressAfterMs: PROGRESS_AFTER_MS,
          offlineAfterMs: OFFLINE_AFTER_MS,
          statusSettlesMs: STATUS_SETTLES_MS,
        }}
      />
    );
  }
  const screen = await render(screenOf(room), { wrapper });
  /** Types `name` in the field and taps Join. */
  async function joinWith(name: string) {
    await userEvent.fill(screen.getByRole('textbox', { name: 'Your name' }), name);
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
  }
  return {
    screen,
    pageRest,
    joinWith,
    ...handlers,
    gapPasses: () => scheduler.advance(REFUSAL_GAP_MS),
    wait: (ms: number) => scheduler.advance(ms),
    /** Shows the room as `shown` now, as the room does when its connection changes. */
    show: (shown: JoiningRoom) => screen.rerender(screenOf(shown)),
  };
}

describe('JoiningScreen', () => {
  it('says nothing while opening, until the wait before showing progress passes', async () => {
    const { screen, wait } = await renderScreen({ status: 'opening' });
    wait(PROGRESS_AFTER_MS - 1);
    await expect.element(screen.getByRole('status')).toHaveTextContent('');
    await expect.element(screen.getByRole('textbox')).not.toBeInTheDocument();
  });

  it('says it is opening the receipt once the wait passes, before anything has arrived', async () => {
    const { screen, wait } = await renderScreen({ status: 'opening' });
    wait(PROGRESS_AFTER_MS);
    await expect.element(screen.getByRole('status')).toHaveTextContent('Opening the receipt…');
  });

  it('asks who you are, with focus on the question, and says which receipt you are joining', async () => {
    const { screen } = await renderScreen();
    await expect.element(screen.getByRole('heading', { name: 'Who are you?' })).toHaveFocus();
    await expect
      .element(screen.getByText(/^You're joining/))
      .toHaveTextContent(
        "You're joining Late dinner at Trattoria Luigi, Friday, March 6 · 9:45 PM.",
      );
  });

  it('lists everyone on the receipt, saying who is here now', async () => {
    const { screen } = await renderScreen();
    const list = screen.getByRole('region', { name: 'Or choose your name on the receipt' });
    await expect.element(list.getByRole('button', { name: 'Alice, here now' })).toBeVisible();
    await expect.element(list.getByRole('button', { name: 'Bob', exact: true })).toBeVisible();
  });

  it("says no one's on the receipt once everyone is removed, in place of the names", async () => {
    const { screen, show, pageRest } = await renderScreen();
    const names = screen.getByRole('region', { name: 'Or choose your name on the receipt' });
    const nobody = "No one's on this receipt yet, so you'll be the first.";
    // The names are still there while a finger is down, so their heading is too.
    pageRest.touched();
    await show({ ...online, people: [] });
    await expect.element(names.getByRole('button', { name: 'Bob', exact: true })).toBeVisible();

    pageRest.letGo();

    await expect.element(screen.getByText(nobody)).toBeVisible();
    await expect.element(names).not.toBeInTheDocument();
    await expect.element(screen.getByRole('list')).not.toBeInTheDocument();
    // A label that points at the heading, now gone, would name the section after nothing.
    expect(screen.getByText(nobody).element().parentElement).not.toHaveAttribute('aria-labelledby');
  });

  it('joins as the person whose name is tapped', async () => {
    const { screen, onJoinAs } = await renderScreen();
    await userEvent.click(screen.getByRole('button', { name: 'Bob', exact: true }));
    expect(onJoinAs).toHaveBeenCalledExactlyOnceWith(bob.id, 'forget');
  });

  it('joins with a name nobody on the receipt has', async () => {
    const { joinWith, onJoinWithNewName } = await renderScreen();
    await joinWith('Carol');
    expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Carol', 'forget');
  });

  it('marks the row with the name being typed, without asking yet', async () => {
    const { screen } = await renderScreen();
    await userEvent.fill(screen.getByRole('textbox', { name: 'Your name' }), 'bob');
    await expect
      .element(screen.getByRole('button', { name: 'Bob', exact: true }))
      .toHaveAccessibleDescription('Same name');
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves no row as a long name comes to match and stops matching', async () => {
    const long = participantNamed('Jean-Baptiste Emmanuel Zorg', 2);
    const { screen } = await renderScreen({ ...online, people: [alice, long, bob] });
    // A phone's width, so the long name wraps.
    screen.container.style.width = '320px';
    const field = screen.getByRole('textbox', { name: 'Your name' });
    const longRow = screen.getByRole('button', { name: long.name, exact: true });
    const bobRow = screen.getByRole('button', { name: 'Bob', exact: true });
    function where() {
      return [
        longRow.element().getBoundingClientRect().height,
        bobRow.element().getBoundingClientRect().top,
      ];
    }
    await userEvent.fill(field, 'Jean-Baptiste Emmanuel Zor');
    const before = where();
    await userEvent.fill(field, 'Jean-Baptiste Emmanuel Zorg');
    await expect.element(longRow).toHaveAccessibleDescription('Same name');
    expect(where()).toEqual(before);
    await userEvent.fill(field, 'Jean-Baptiste Emmanuel Zorgx');
    await expect.element(longRow).not.toHaveAccessibleDescription('Same name');
    expect(where()).toEqual(before);
  });

  it('asks whether you are the person with the same name when Join is tapped, and joins as them on yes', async () => {
    const { screen, joinWith, onJoinAs, onJoinWithNewName } = await renderScreen();
    await joinWith('Bob');
    const sheet = screen.getByRole('dialog', {
      name: "There's already a Bob on this receipt. Is that you?",
    });
    await userEvent.click(sheet.getByRole('button', { name: "Yes, I'm that Bob" }));
    expect(onJoinAs).toHaveBeenCalledExactlyOnceWith(bob.id, 'forget');
    expect(onJoinWithNewName).not.toHaveBeenCalled();
  });

  it('says what you would be shown as if you are someone else, advises an initial, and says the name can change', async () => {
    const { screen, joinWith } = await renderScreen();
    await joinWith('bob');
    const sheet = screen.getByRole('dialog');
    await expect
      .element(sheet.getByText(/^If you're someone else/))
      .toHaveTextContent("If you're someone else, you'll show as bob 2.");
    await expect
      .element(sheet.getByText(/^Adding an initial/))
      .toHaveTextContent(
        "Adding an initial, like “bob M.”, helps everyone tell you apart. You can rename yourself under People once you've joined.",
      );
  });

  it('joins at once as another person with the name, as typed, on no', async () => {
    const { screen, joinWith, onJoinAs, onJoinWithNewName } = await renderScreen();
    await joinWith('bob');
    await userEvent.click(screen.getByRole('button', { name: 'No, join as another bob' }));
    expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('bob', 'forget');
    expect(onJoinAs).not.toHaveBeenCalled();
  });

  it('asks about the person shown with a number when their name and number are typed', async () => {
    const secondBob = { ...participantNamed('Bob', 2), id: personIdFor('second bob'), number: 2 };
    const { screen, joinWith, onJoinWithNewName } = await renderScreen({
      ...online,
      people: [alice, bob, secondBob],
    });
    await joinWith('Bob 2');
    const sheet = screen.getByRole('dialog', {
      name: "There's already a Bob 2 on this receipt. Is that you?",
    });
    await expect
      .element(sheet.getByText(/^If you're someone else/))
      .toHaveTextContent("If you're someone else, you'll show as Bob 3.");
    await userEvent.click(sheet.getByRole('button', { name: 'No, join as another Bob' }));
    expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Bob', 'forget');
  });

  it('says the name you would show as again when someone else with the name joins while it asks', async () => {
    const { screen, joinWith, show, onJoinWithNewName } = await renderScreen();
    await joinWith('Bob');
    const secondBob = { ...participantNamed('Bob', 2), id: personIdFor('second bob'), number: 2 };
    await show({ ...online, people: [alice, bob, secondBob] });
    const sheet = screen.getByRole('dialog');
    await expect
      .element(sheet.getByText(/^If you're someone else/))
      .toHaveTextContent("If you're someone else, you'll show as Bob 3.");
    await userEvent.click(sheet.getByRole('button', { name: 'No, join as another Bob' }));
    expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Bob', 'forget');
  });

  it('joins as another Bob on no after "Bob 2" was typed, even once the first Bob is removed', async () => {
    const secondBob = { ...participantNamed('Bob', 2), id: personIdFor('second bob'), number: 2 };
    const { screen, joinWith, show, onJoinWithNewName } = await renderScreen({
      ...online,
      people: [alice, bob, secondBob],
    });
    await joinWith('Bob 2');
    await show({ ...online, people: [alice, { ...secondBob, number: null }] });
    const sheet = screen.getByRole('dialog');
    await expect
      .element(sheet.getByText(/^If you're someone else/))
      .toHaveTextContent("If you're someone else, you'll show as Bob 2.");
    await userEvent.click(sheet.getByRole('button', { name: 'No, join as another Bob' }));
    expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Bob', 'forget');
  });

  it('closes, moving focus to the field, when the person it asks about is removed', async () => {
    const { screen, joinWith, show, onJoinAs } = await renderScreen();
    await joinWith('Bob');
    await expect.element(screen.getByRole('dialog')).toBeVisible();
    await show({ ...online, people: [alice] });
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
    expect(onJoinAs).not.toHaveBeenCalled();
  });

  it('closes on ✕ without joining, moving focus to the field to change the name', async () => {
    const { screen, joinWith, onJoinAs, onJoinWithNewName } = await renderScreen();
    await joinWith('Bob');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
    expect(onJoinAs).not.toHaveBeenCalled();
    expect(onJoinWithNewName).not.toHaveBeenCalled();
  });

  it('refuses a name that names nobody beside the field, keeping what was typed', async () => {
    const { screen, joinWith, gapPasses, onJoinWithNewName } = await renderScreen();
    await joinWith('!!');
    gapPasses();
    const field = screen.getByRole('textbox', { name: 'Your name' });
    await expect
      .element(field)
      .toHaveAccessibleDescription('A name needs a letter or a number. Add one to join.');
    await expect.element(field).toHaveValue('!!');
    expect(onJoinWithNewName).not.toHaveBeenCalled();
  });

  it('says you will be the first when nobody is on the receipt', async () => {
    const { screen } = await renderScreen({ status: 'online', receipt, people: [], hereNow: [] });
    await expect
      .element(screen.getByText("No one's on this receipt yet, so you'll be the first."))
      .toBeVisible();
  });

  it('offline, says who is here is unknown, and still lets you choose your name', async () => {
    const { screen, onJoinAs } = await renderScreen({
      status: 'offline',
      receipt,
      people: [alice, bob],
    });
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(
        "You're offline, so we can't see who's here now. You can still choose your name.",
      );
    await userEvent.click(screen.getByRole('button', { name: 'Alice', exact: true }));
    expect(onJoinAs).toHaveBeenCalledExactlyOnceWith(alice.id, 'forget');
  });

  it("opens from this phone's saved copy, then shows it once the room hasn't answered in time, saying it can't reach it", async () => {
    const { screen, wait, onJoinAs } = await renderScreen({
      status: 'connecting',
      receipt,
      people: [alice, bob],
    });
    wait(OFFLINE_AFTER_MS - 1);
    await expect.element(screen.getByRole('status')).toHaveTextContent('Opening the receipt…');
    await expect.element(screen.getByRole('textbox')).not.toBeInTheDocument();
    wait(1);
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(
        "We can't reach the receipt right now, so we can't see who's here. You can still choose your name.",
      );
    await expect.element(screen.getByRole('heading', { name: 'Who are you?' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Bob', exact: true }));
    expect(onJoinAs).toHaveBeenCalledExactlyOnceWith(bob.id, 'forget');
  });

  it('keeps what was typed and asked when the room answers after the wait', async () => {
    const { screen, wait, joinWith, show } = await renderScreen({
      status: 'connecting',
      receipt,
      people: [alice, bob],
    });
    wait(OFFLINE_AFTER_MS);
    await joinWith('Bob');
    const question = screen.getByRole('dialog');
    await expect.element(question).toBeVisible();
    await show(online);
    await expect.element(question).toBeVisible();
    await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveValue('Bob');
    await expect
      .element(screen.getByRole('button', { name: 'Alice, here now', exact: true }))
      .toBeInTheDocument();
  });

  it('says it is reconnecting only once that has lasted, and says nothing of a brief drop', async () => {
    const { screen, wait, show } = await renderScreen();
    const reconnecting: JoiningRoom = {
      status: 'reconnecting',
      receipt,
      people: [alice, bob],
      hereAMomentAgo: [alice.id],
    };
    await show(reconnecting);
    const status = screen.getByRole('status');
    await expect
      .element(screen.getByRole('button', { name: 'Alice, here a moment ago', exact: true }))
      .toBeInTheDocument();
    await expect.element(status).toHaveTextContent('');
    wait(STATUS_SETTLES_MS - 1);
    await expect.element(status).toHaveTextContent('');
    await show(online);
    wait(STATUS_SETTLES_MS);
    await expect.element(status).toHaveTextContent('');
    await show(reconnecting);
    wait(STATUS_SETTLES_MS);
    await expect
      .element(status)
      .toHaveTextContent('Reconnecting. The names marked were here when this phone lost touch.');
  });

  it('keeps saying it is reconnecting through a moment back online, as the bar does, until being back has lasted', async () => {
    const { screen, wait, show } = await renderScreen();
    const reconnecting: JoiningRoom = {
      status: 'reconnecting',
      receipt,
      people: [alice, bob],
      hereAMomentAgo: [alice.id],
    };
    const said = 'Reconnecting. The names marked were here when this phone lost touch.';
    await show(reconnecting);
    wait(STATUS_SETTLES_MS);
    const status = screen.getByRole('status');
    await expect.element(status).toHaveTextContent(said);
    await show(online);
    wait(STATUS_SETTLES_MS - 1);
    await expect.element(status).toHaveTextContent(said);
    await show(reconnecting);
    wait(STATUS_SETTLES_MS);
    await expect.element(status).toHaveTextContent(said);
    await show(online);
    wait(STATUS_SETTLES_MS);
    await expect.element(status).toHaveTextContent('');
  });

  /** A list longer than a small phone's screen. */
  const longList = Array.from({ length: 14 }, (_, index) =>
    participantNamed(`Guest number ${index + 1}`, index),
  );

  /** At `width` by 568px, the browser's own size again once the test ends. */
  async function sizedTo(width: number) {
    const { innerWidth, innerHeight } = window;
    await page.viewport(width, 568);
    onTestFinished(() => page.viewport(innerWidth, innerHeight));
  }

  /** The long list, saying `words` in the pinned note, offline or once it can't reach the room. */
  async function longListSaying(words: string) {
    const status = words.startsWith('We') ? 'connecting' : 'offline';
    const rendered = await renderScreen({ status, receipt, people: longList });
    rendered.wait(OFFLINE_AFTER_MS);
    const note = rendered.screen.getByTestId('connection-note');
    await expect.element(note).toHaveTextContent(words);
    // The screen has opened, and its heading has taken focus, before a test scrolls.
    await expect
      .element(rendered.screen.getByRole('heading', { name: 'Who are you?' }))
      .toHaveFocus();
    return { ...rendered, note };
  }

  /** Where the pinned note's box is on the screen. */
  function boxOf(note: Locator) {
    const box = note.element().querySelector('p')?.getBoundingClientRect();
    if (box === undefined) throw new Error('The pinned note has no box.');
    return box;
  }

  const offlineWords =
    "You're offline, so we can't see who's here now. You can still choose your name.";
  const unreachableWords =
    "We can't reach the receipt right now, so we can't see who's here. You can still choose your name.";

  describe.each([320, 390])('on a %ipx screen', (width) => {
    it.each([offlineWords, unreachableWords])(
      'pins "%s" to the bottom, never over the last name at the end of a long list',
      async (words) => {
        await sizedTo(width);
        const { screen, note } = await longListSaying(words);
        const last = screen.getByRole('button', { name: 'Guest number 14', exact: true });
        // Scrolled to the end of the page, where the last name is.
        window.scrollTo(0, document.documentElement.scrollHeight);
        await expect.element(last).toBeInViewport();
        const box = boxOf(note);
        expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
        expect(last.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(box.top);
      },
    );
  });

  it.each([offlineWords, unreachableWords])(
    'keeps a name in the middle of a long list clear of "%s" as it takes focus on a 320px screen',
    async (words) => {
      await sizedTo(320);
      const { screen, note } = await longListSaying(words);
      const middle = screen.getByRole('button', { name: 'Guest number 7', exact: true });
      // Scrolled so the name ends just above the bottom of the screen, behind the note, where the
      // browser counts it as in view and wouldn't scroll to it.
      const { bottom } = middle.element().getBoundingClientRect();
      window.scrollBy(0, bottom - (window.innerHeight - 8));
      // Tabbed to from the name before it.
      const before = screen.getByRole('button', { name: 'Guest number 6', exact: true });
      before.element().focus({ preventScroll: true });
      await userEvent.tab();
      await expect.element(middle).toHaveFocus();
      expect(middle.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(boxOf(note).top);
    },
  );

  it('joins no one at a tap on the pinned note over a name on a 320px screen', async () => {
    await sizedTo(320);
    const { screen, note, onJoinAs } = await longListSaying(offlineWords);
    window.scrollTo(0, 0);
    const box = boxOf(note);
    const behind = screen.getByRole('button', { name: /^Guest number/u }).all();
    // A name lies behind the note's centre, which a tap there mustn't reach.
    const middle = box.top + box.height / 2;
    expect(
      behind.some((row) => {
        const { top, bottom } = row.element().getBoundingClientRect();
        return top <= middle && middle <= bottom;
      }),
    ).toBe(true);
    // Tapped at its centre without waiting for it to take taps, as a person would.
    await userEvent.click(note.getByText(offlineWords), { force: true });
    expect(onJoinAs).not.toHaveBeenCalled();
  });

  it('fits a 303px window, as a 320px one with a scrollbar beside the page leaves', async () => {
    await sizedTo(303);
    await renderScreen({ status: 'offline', receipt, people: longList });
    const pageBox = document.documentElement;
    expect(pageBox.scrollWidth).toBeLessThanOrEqual(pageBox.clientWidth);
  });

  describe('when someone else removes a name, or joins an empty list', () => {
    const headingWords = 'Or choose your name on the receipt';
    const nobodyWords = "No one's on this receipt yet, so you'll be the first.";

    /** The screen's list heading, and the row of each name. */
    function namesOn(screen: { readonly getByRole: Locator['getByRole'] }) {
      return {
        heading: screen.getByRole('heading', { name: headingWords }),
        rowOf: (name: string) => screen.getByRole('button', { name, exact: true }),
      };
    }

    it('moves focus from the name to the heading above the names once its row goes, not before', async () => {
      const { screen, show, pageRest } = await renderScreen({ ...online, hereNow: [] });
      const { heading, rowOf } = namesOn(screen);
      rowOf('Bob').element().focus();
      pageRest.touched();
      await show({ ...online, people: [alice], hereNow: [] });
      await expect.element(rowOf('Bob')).toHaveFocus();

      pageRest.letGo();

      await expect.element(rowOf('Bob')).not.toBeInTheDocument();
      await expect.element(heading).toHaveFocus();
    });

    it('leaves focus where it is when another name is removed', async () => {
      const { screen, show } = await renderScreen({ ...online, hereNow: [] });
      const { rowOf } = namesOn(screen);
      rowOf('Alice').element().focus();

      await show({ ...online, people: [alice], hereNow: [] });

      await expect.element(rowOf('Bob')).not.toBeInTheDocument();
      await expect.element(rowOf('Alice')).toHaveFocus();
    });

    it("leaves focus in the field as the names go, to what says no one's on the receipt", async () => {
      const { screen, show } = await renderScreen();
      const field = screen.getByRole('textbox', { name: 'Your name' });
      await userEvent.fill(field, 'Carol');

      await show({ ...online, people: [] });

      await expect.element(screen.getByText(nobodyWords)).toBeVisible();
      await expect.element(field).toHaveFocus();
    });

    it("moves focus from the last name to what says no one's on the receipt", async () => {
      const { screen, show } = await renderScreen({ ...online, people: [bob], hereNow: [] });
      namesOn(screen).rowOf('Bob').element().focus();

      await show({ ...online, people: [], hereNow: [] });

      await expect.element(screen.getByText(nobodyWords)).toHaveFocus();
    });

    it("moves focus on from the heading to what says no one's on the receipt once every name has gone", async () => {
      const { screen, show } = await renderScreen({ ...online, hereNow: [] });
      const { heading, rowOf } = namesOn(screen);
      rowOf('Bob').element().focus();
      await show({ ...online, people: [alice], hereNow: [] });
      await expect.element(heading).toHaveFocus();

      await show({ ...online, people: [], hereNow: [] });

      await expect.element(screen.getByText(nobodyWords)).toHaveFocus();
    });

    it("moves focus from what says no one's on the receipt to the heading when someone joins", async () => {
      const { screen, show } = await renderScreen({ ...online, people: [bob], hereNow: [] });
      namesOn(screen).rowOf('Bob').element().focus();
      await show({ ...online, people: [], hereNow: [] });
      await expect.element(screen.getByText(nobodyWords)).toHaveFocus();

      await show({ ...online, people: [alice], hereNow: [] });

      await expect.element(namesOn(screen).heading).toHaveFocus();
    });

    it('leaves focus in the field when someone joins an empty list', async () => {
      const { screen, show } = await renderScreen({ ...online, people: [], hereNow: [] });
      const field = screen.getByRole('textbox', { name: 'Your name' });
      await userEvent.fill(field, 'Carol');

      await show({ ...online, people: [alice], hereNow: [] });

      await expect.element(namesOn(screen).rowOf('Alice')).toBeVisible();
      await expect.element(field).toHaveFocus();
    });

    it('takes Enter on a name whose row waits to go as that name', async () => {
      const { screen, show, pageRest, onJoinAs } = await renderScreen({ ...online, hereNow: [] });
      const { rowOf } = namesOn(screen);
      rowOf('Bob').element().focus();
      pageRest.touched();
      await show({ ...online, people: [alice], hereNow: [] });

      await userEvent.keyboard('{Enter}');

      expect(onJoinAs).toHaveBeenCalledExactlyOnceWith(bob.id, 'forget');
      await expect.element(rowOf('Bob')).toHaveFocus();
    });

    it('joins nobody on Enter once the name that had focus has gone', async () => {
      const { screen, show, onJoinAs } = await renderScreen({ ...online, hereNow: [] });
      const { heading, rowOf } = namesOn(screen);
      rowOf('Bob').element().focus();
      await show({ ...online, people: [alice], hereNow: [] });
      await expect.element(heading).toHaveFocus();

      await userEvent.keyboard('{Enter}');

      expect(onJoinAs).not.toHaveBeenCalled();
    });

    it('goes on from the heading to the first name on Tab', async () => {
      const { screen, show } = await renderScreen({ ...online, hereNow: [] });
      const { heading, rowOf } = namesOn(screen);
      rowOf('Bob').element().focus();
      await show({ ...online, people: [alice], hereNow: [] });
      await expect.element(heading).toHaveFocus();

      await userEvent.tab();

      await expect.element(rowOf('Alice')).toHaveFocus();
    });

    it('skips the heading on Shift+Tab from the first name', async () => {
      const { screen } = await renderScreen({ ...online, hereNow: [] });
      namesOn(screen).rowOf('Alice').element().focus();

      await userEvent.tab({ shift: true });

      await expect
        .element(screen.getByRole('checkbox', { name: 'Remember my name on this phone' }))
        .toHaveFocus();
    });

    it('leaves focus in the field as a name on the receipt is typed there, after focus moved to the heading', async () => {
      const { screen, show } = await renderScreen({ ...online, hereNow: [] });
      const { heading, rowOf } = namesOn(screen);
      rowOf('Bob').element().focus();
      await show({ ...online, people: [alice], hereNow: [] });
      await expect.element(heading).toHaveFocus();
      const field = screen.getByRole('textbox', { name: 'Your name' });

      // Alice's row is marked at the fifth letter, which draws the names again.
      await userEvent.type(field, 'Alice B');

      await expect.element(field).toHaveValue('Alice B');
      await expect.element(field).toHaveFocus();
    });

    it('scrolls nothing as focus moves to a heading above the screen', async () => {
      await sizedTo(320);
      const room = { ...online, people: longList, hereNow: [] };
      const { screen, show } = await renderScreen(room);
      await expect.element(screen.getByRole('heading', { name: 'Who are you?' })).toHaveFocus();
      const { heading, rowOf } = namesOn(screen);
      // Reading from the fifth name on, with the heading above the top of the screen.
      window.scrollBy(0, rowOf('Guest number 5').element().getBoundingClientRect().top);
      const going = rowOf('Guest number 10');
      going.element().focus({ preventScroll: true });
      function readingAt() {
        return rowOf('Guest number 7').element().getBoundingClientRect().top;
      }
      const before = readingAt();
      expect(heading.element().getBoundingClientRect().bottom).toBeLessThan(0);

      await show({ ...room, people: longList.filter(({ name }) => name !== 'Guest number 10') });

      await expect.element(heading).toHaveFocus();
      expect(readingAt()).toBe(before);
    });
  });

  it('moves neither the field nor any name as the connection comes and goes', async () => {
    const { screen, wait, show } = await renderScreen();
    const field = screen.getByRole('textbox', { name: 'Your name' });
    const names = screen.getByRole('region', { name: 'Or choose your name on the receipt' });
    function where() {
      return [field, names.getByRole('button').first(), names.getByRole('button').last()].map(
        (control) => control.element().getBoundingClientRect().top,
      );
    }
    const before = where();
    await show({ status: 'reconnecting', receipt, people: [alice, bob], hereAMomentAgo: [] });
    wait(STATUS_SETTLES_MS);
    await expect.element(screen.getByRole('status')).toHaveTextContent('Reconnecting.');
    expect(where()).toEqual(before);
    await show({ status: 'offline', receipt, people: [alice, bob] });
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(
        "You're offline, so we can't see who's here now. You can still choose your name.",
      );
    expect(where()).toEqual(before);
  });

  it('reconnecting, marks who was here a moment ago, and says so', async () => {
    const { screen } = await renderScreen({
      status: 'reconnecting',
      receipt,
      people: [alice, bob],
      hereAMomentAgo: [alice.id],
    });
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Reconnecting. The names marked were here when this phone lost touch.');
    const names = screen.getByRole('region', { name: 'Or choose your name on the receipt' });
    await expect
      .element(names.getByRole('button', { name: 'Alice, here a moment ago', exact: true }))
      .toBeVisible();
    await expect.element(names.getByRole('button', { name: 'Bob', exact: true })).toBeVisible();
  });

  it('reconnecting with nobody marked, says only that it is reconnecting', async () => {
    const { screen } = await renderScreen({
      status: 'reconnecting',
      receipt,
      people: [alice, bob],
      hereAMomentAgo: [],
    });
    const status = screen.getByRole('status');
    await expect.element(status).toHaveTextContent('Reconnecting.');
    await expect.element(status).not.toHaveTextContent('marked');
  });

  describe('"Remember my name on this phone"', () => {
    /** The box, wherever the screen is. */
    function box() {
      return page.getByRole('checkbox', { name: 'Remember my name on this phone' });
    }

    it('sits under the name field, unticked, so joining forgets any name remembered before', async () => {
      const { screen, joinWith, onJoinWithNewName } = await renderScreen();
      await expect.element(box()).not.toBeChecked();
      const field = screen.getByRole('textbox', { name: 'Your name' }).element();
      const firstName = screen.getByRole('button', { name: 'Alice, here now' }).element();
      const { top } = box().element().getBoundingClientRect();
      expect(top).toBeGreaterThan(field.getBoundingClientRect().bottom);
      expect(top).toBeLessThan(firstName.getBoundingClientRect().top);
      await joinWith('Carol');
      expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Carol', 'forget');
    });

    it('ticked, remembers a name typed', async () => {
      const { joinWith, onJoinWithNewName } = await renderScreen();
      await userEvent.click(box());
      await joinWith('Carol');
      expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Carol', 'remember');
    });

    it('ticked, remembers a name on the receipt, tapped or confirmed', async () => {
      const { screen, joinWith, onJoinAs } = await renderScreen();
      await userEvent.click(box());
      await userEvent.click(screen.getByRole('button', { name: 'Bob', exact: true }));
      expect(onJoinAs).toHaveBeenLastCalledWith(bob.id, 'remember');
      await joinWith('Alice');
      await userEvent.click(screen.getByRole('button', { name: "Yes, I'm that Alice" }));
      expect(onJoinAs).toHaveBeenLastCalledWith(alice.id, 'remember');
    });

    it('ticks from its words, a target at least 44px each way', async () => {
      const { screen } = await renderScreen();
      const label = screen.getByText('Remember my name on this phone');
      await userEvent.click(label);
      await expect.element(box()).toBeChecked();
      const { width, height } = label.element().getBoundingClientRect();
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    });
  });

  describe('with a name this phone remembers', () => {
    /** The screen's question, whether to join as `name`. */
    function question(name: string) {
      return page.getByRole('heading', { level: 1, name: `Join as ${name}?` });
    }

    it('asks whether to join with it first, with focus on the question, saying which receipt', async () => {
      const { screen } = await renderScreen(online, 'Big Mac Mia');
      await expect.element(question('Big Mac Mia')).toHaveFocus();
      await expect
        .element(screen.getByText(/^You're joining/))
        .toHaveTextContent(
          "You're joining Late dinner at Trattoria Luigi, Friday, March 6 · 9:45 PM.",
        );
      await expect.element(screen.getByText('The name this phone remembers for you')).toBeVisible();
      await expect.element(screen.getByRole('textbox')).not.toBeInTheDocument();
    });

    it('joins with it on yes, still remembering it', async () => {
      const { screen, onJoinWithNewName, onJoinAs } = await renderScreen(online, 'Big Mac Mia');
      await userEvent.click(screen.getByRole('button', { name: 'Yes, join as Big Mac Mia' }));
      expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Big Mac Mia', 'remember');
      expect(onJoinAs).not.toHaveBeenCalled();
    });

    it('asks up front whether you are the person on the receipt with it, with focus on the question', async () => {
      const { screen } = await renderScreen(online, 'bob');
      await expect
        .element(
          screen.getByRole('heading', {
            level: 1,
            name: 'Bob is already on this receipt. Is that you?',
          }),
        )
        .toHaveFocus();
      await expect
        .element(screen.getByRole('button', { name: 'Join as Bob?' }))
        .not.toBeInTheDocument();
      await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
    });

    it('joins as the person on the receipt on "Yes, I\'m that Bob", still remembering the name', async () => {
      const { screen, onJoinAs, onJoinWithNewName } = await renderScreen(online, 'Bob');
      await userEvent.click(screen.getByRole('button', { name: "Yes, I'm that Bob" }));
      expect(onJoinAs).toHaveBeenCalledExactlyOnceWith(bob.id, 'remember');
      expect(onJoinWithNewName).not.toHaveBeenCalled();
    });

    it('says whether the person on the receipt with it is here now', async () => {
      const { screen } = await renderScreen(online, 'Alice');
      await expect.element(screen.getByText('Alice, here now', { exact: true })).toBeVisible();
    });

    it('goes to "Who are you?" on "No, I\'m a different Bob", with the name in the field and focus on it, joining nobody', async () => {
      const { screen, onJoinAs, onJoinWithNewName } = await renderScreen(online, 'Bob');
      await userEvent.click(screen.getByRole('button', { name: "No, I'm a different Bob" }));
      const field = screen.getByRole('textbox', { name: 'Your name' });
      await expect.element(field).toHaveFocus();
      await expect.element(field).toHaveValue('Bob');
      expect(onJoinWithNewName).not.toHaveBeenCalled();
      expect(onJoinAs).not.toHaveBeenCalled();
    });

    it('asks again in the sheet when the name is kept, then joins as another Bob on no', async () => {
      const { screen, onJoinWithNewName } = await renderScreen(online, 'Bob');
      await userEvent.click(screen.getByRole('button', { name: "No, I'm a different Bob" }));
      await userEvent.click(screen.getByRole('button', { name: 'Join' }));
      await userEvent.click(screen.getByRole('button', { name: 'No, join as another Bob' }));
      expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Bob', 'forget');
    });

    it('goes to "Who are you?" on "Use a different name", with focus on its heading, the field empty and the box unticked', async () => {
      const { screen, joinWith, onJoinWithNewName } = await renderScreen(online, 'Big Mac Mia');
      await userEvent.click(screen.getByRole('button', { name: 'Use a different name' }));
      await expect.element(screen.getByRole('heading', { name: 'Who are you?' })).toHaveFocus();
      await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveValue('');
      await expect
        .element(screen.getByRole('checkbox', { name: 'Remember my name on this phone' }))
        .not.toBeChecked();
      await joinWith('Mia');
      expect(onJoinWithNewName).toHaveBeenCalledExactlyOnceWith('Mia', 'forget');
    });

    it('offline, says who is here is unknown, as "Who are you?" does', async () => {
      const { screen } = await renderScreen(
        { status: 'offline', receipt, people: [alice, bob] },
        'Big Mac Mia',
      );
      await expect
        .element(screen.getByRole('status'))
        .toHaveTextContent(
          "You're offline, so we can't see who's here now. You can still choose your name.",
        );
      await expect.element(question('Big Mac Mia')).toHaveFocus();
    });

    it("shows once the room hasn't answered in time, saying it can't reach it", async () => {
      const { screen, wait } = await renderScreen(
        { status: 'connecting', receipt, people: [alice, bob] },
        'Big Mac Mia',
      );
      wait(OFFLINE_AFTER_MS - 1);
      await expect.element(question('Big Mac Mia')).not.toBeInTheDocument();
      wait(1);
      await expect
        .element(screen.getByRole('status'))
        .toHaveTextContent(
          "We can't reach the receipt right now, so we can't see who's here. You can still choose your name.",
        );
      await expect.element(question('Big Mac Mia')).toHaveFocus();
    });

    it('reconnecting, says only that it is reconnecting, since no names are marked here', async () => {
      const { screen } = await renderScreen(
        { status: 'reconnecting', receipt, people: [alice, bob], hereAMomentAgo: [alice.id] },
        'Big Mac Mia',
      );
      const status = screen.getByRole('status');
      await expect.element(status).toHaveTextContent('Reconnecting.');
      await expect.element(status).not.toHaveTextContent('marked');
    });

    it('says at once which names are marked on going on to "Who are you?" while reconnecting', async () => {
      const { screen, wait, show } = await renderScreen(online, 'Big Mac Mia');
      await show({
        status: 'reconnecting',
        receipt,
        people: [alice, bob],
        hereAMomentAgo: [alice.id],
      });
      wait(STATUS_SETTLES_MS);
      const status = screen.getByRole('status');
      await expect.element(status).toHaveTextContent('Reconnecting.');
      await expect.element(status).not.toHaveTextContent('marked');
      await userEvent.click(screen.getByRole('button', { name: 'Use a different name' }));
      await expect
        .element(status)
        .toHaveTextContent('Reconnecting. The names marked were here when this phone lost touch.');
    });

    it('fits a long name on the receipt in a 303px window, wrapping every answer', async () => {
      await sizedTo(303);
      const long = participantNamed('Maximiliana Konstantinopoulou-Papadimitriou', 2);
      await renderScreen({ ...online, people: [alice, bob, long] }, long.name);
      await expect
        .element(page.getByRole('button', { name: `No, I'm a different ${long.name}` }))
        .toBeVisible();
      const pageBox = document.documentElement;
      expect(pageBox.scrollWidth).toBeLessThanOrEqual(pageBox.clientWidth);
    });

    it('fits a long name in a 303px window, as a 320px one with a scrollbar beside the page leaves', async () => {
      await sizedTo(303);
      await renderScreen(online, 'Maximiliana Konstantinopoulou-Papadimitriou');
      await expect
        .element(question('Maximiliana Konstantinopoulou-Papadimitriou'))
        .toBeInTheDocument();
      const pageBox = document.documentElement;
      expect(pageBox.scrollWidth).toBeLessThanOrEqual(pageBox.clientWidth);
    });
  });
});
