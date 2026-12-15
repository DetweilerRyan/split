import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect, useState } from 'react';
import { expect, fn, waitFor } from 'storybook/test';

import { type Participant, roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { fakeAnimationFrames } from '../animationFrames.testing';
import { fakeViewerLocale } from '../viewerLocale.testing';
import { JoiningScreen, type JoiningRoom, type ReceiptToJoin } from './JoiningScreen';

const receipt: ReceiptToJoin = {
  title: 'Trattoria Luigi',
  mealType: 'Late dinner',
  purchasedAt: roomMetaSchema.parse({ purchasedAt: '2026-03-06T21:45' }).purchasedAt,
};

const alice = participantNamed('Alice', 0);
const bob = participantNamed('Bob', 1);
const carol = participantNamed('Carol', 2);
/** A second Bob, who joined after the first, so the room shows him as "Bob 2". */
const secondBob = participantNamed('Bob', 3, 2);

/** Stands still until a story lets a refusal's gap pass. */
const scheduler = fakeScheduler();

/**
 * Once the screen has started its waits on `own`, a scheduler only its story uses, so a story lets
 * them pass only then. Storybook can run a story's play before the screen's effects have, and no
 * other story's waits count on a scheduler of its own.
 */
async function screenWaiting(own: { readonly pending: () => number }) {
  await waitFor(() => expect(own.pending()).toBeGreaterThan(0));
}

/** The `Opening` story's own scheduler. */
const openingScheduler = fakeScheduler();

/** The `OfflineFromTheStart` story's own scheduler. */
const offlineFromTheStartScheduler = fakeScheduler();

// Times are written in the viewer's locale and time zone, which the room's root provides. The story
// provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } } as const;

const meta = {
  component: JoiningScreen,
  decorators: [
    (Story) => (
      <ViewerLocale>
        <Story />
      </ViewerLocale>
    ),
  ],
  args: {
    roomAnswered: true,
    room: { status: 'online', receipt, people: [alice, bob, carol], hereNow: [] },
    rememberedName: null,
    onJoinAs: fn(),
    onJoinWithNewName: fn(),
    scheduler,
    frames: fakeAnimationFrames(),
    config: {
      refusalGapMs: 100,
      progressAfterMs: 400,
      offlineAfterMs: 5000,
      statusSettlesMs: 2000,
    },
  },
  // The screen is the whole page, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof JoiningScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The link is open, but nothing about the receipt has arrived yet. Progress shows only after a
 * wait, so a receipt that arrives at once shows no flash of it; the story lets the wait pass.
 */
export const Opening: Story = {
  args: { room: { status: 'opening' }, scheduler: openingScheduler },
  play: async ({ canvas, args }) => {
    await screenWaiting(openingScheduler);
    openingScheduler.advance(args.config.progressAfterMs);
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent('Opening the receipt…'),
    );
  },
};

/**
 * A first visit: the receipt, and everyone on it to choose from, with nobody here yet. "Remember my
 * name on this phone" starts unticked, so joining forgets any name remembered before.
 */
export const PeopleOnTheReceipt: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Who are you?' })).toHaveFocus();
    await expect(
      canvas.getByRole('checkbox', { name: 'Remember my name on this phone' }),
    ).not.toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: 'Bob' }));
    await expect(args.onJoinAs).toHaveBeenCalledWith(bob.id, 'forget');
  },
};

/** The same, on a small phone. */
export const PeopleOnTheReceiptSmallPhone: Story = { globals: smallPhone };

/** Alice is using her name on another phone, so her circle is ringed in green, with a dot. */
export const SomeoneHereNow: Story = {
  args: { room: { status: 'online', receipt, people: [alice, bob, carol], hereNow: [alice.id] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Alice, here now' })).toBeVisible();
  },
};

/** The same, on a small phone. */
export const SomeoneHereNowSmallPhone: Story = { ...SomeoneHereNow, globals: smallPhone };

/** Nobody is on the receipt yet, so the only choice is adding your name. */
export const NobodyOnTheReceipt: Story = {
  args: { room: { status: 'online', receipt, people: [], hereNow: [] } },
};

/** Offline, from this phone's saved copy: the names are there, but who's here now is unknown. */
export const Offline: Story = {
  args: { room: { status: 'offline', receipt, people: [alice, bob, carol] } },
};

/** The same, on a small phone. */
export const OfflineSmallPhone: Story = { ...Offline, globals: smallPhone };

/** Ten more at the table, for a list longer than the screen. */
const theRestOfTheTable = [
  'Dmitri',
  'Esther',
  'Farah',
  'Giulia',
  'Hiroshi',
  'Ingrid',
  'Jamal',
  'Kofi',
  'Lucía',
  'Mateus',
].map((name, index) => participantNamed(name, index + 3));

/**
 * Offline with a list longer than the screen, scrolled to its end: the note stays pinned to the
 * bottom of the screen, and the end of the page keeps room for it, so it never covers the last name.
 */
export const OfflineLongList: Story = {
  args: {
    room: { status: 'offline', receipt, people: [alice, bob, carol, ...theRestOfTheTable] },
  },
  play: async ({ canvas, canvasElement }) => {
    const page = canvasElement.ownerDocument.scrollingElement;
    if (page !== null) page.scrollTop = page.scrollHeight;
    await expect(canvas.getByRole('button', { name: 'Mateus' })).toBeVisible();
  },
};

/** The same, on a small phone. */
export const OfflineLongListSmallPhone: Story = { ...OfflineLongList, globals: smallPhone };

/**
 * Opened offline on a phone that has held this receipt before: its saved copy shows once the room
 * hasn't answered in time, saying it can't reach the receipt. The story lets the wait pass.
 */
export const OfflineFromTheStart: Story = {
  args: {
    room: { status: 'connecting', receipt, people: [alice, bob, carol] },
    scheduler: offlineFromTheStartScheduler,
  },
  play: async ({ canvas, args }) => {
    await screenWaiting(offlineFromTheStartScheduler);
    offlineFromTheStartScheduler.advance(args.config.offlineAfterMs);
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(/^We can't reach the receipt/u),
    );
  },
};

/**
 * Reconnecting: Alice was using her name when this phone lost touch, so her ring and dot are
 * dimmed, and the screen says the marks are as of then.
 */
export const Reconnecting: Story = {
  args: {
    room: {
      status: 'reconnecting',
      receipt,
      people: [alice, bob, carol],
      hereAMomentAgo: [alice.id],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Alice, here a moment ago' })).toBeVisible();
  },
};

/** The same, on a small phone. */
export const ReconnectingSmallPhone: Story = { ...Reconnecting, globals: smallPhone };

/** "Bob" typed: Bob's row is marked "Same name" in place, and nothing else moves. */
export const TypingANameOnTheReceipt: Story = {
  args: { room: { status: 'online', receipt, people: [alice, bob, carol], hereNow: [alice.id] } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Bob');
    await expect(canvas.getByRole('button', { name: 'Bob' })).toHaveAccessibleDescription(
      'Same name',
    );
  },
};

/** The same, on a small phone. */
export const TypingANameOnTheReceiptSmallPhone: Story = {
  ...TypingANameOnTheReceipt,
  globals: smallPhone,
};

/**
 * "Alice" typed while Alice is here now: likely Alice herself, on a second phone. Her row shows
 * both marks.
 */
export const TypingANameSomeoneIsUsing: Story = {
  args: { room: { status: 'online', receipt, people: [alice, bob, carol], hereNow: [alice.id] } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Alice');
    await expect(
      canvas.getByRole('button', { name: 'Alice, here now' }),
    ).toHaveAccessibleDescription('Same name');
  },
};

/** The same, on a small phone. */
export const TypingANameSomeoneIsUsingSmallPhone: Story = {
  ...TypingANameSomeoneIsUsing,
  globals: smallPhone,
};

const maximiliana = participantNamed('Maximiliana Konstantinopoulou-Papadimitriou', 0);
const jeanBaptiste = participantNamed('Jean-Baptiste Emmanuel Zorg', 1);

/**
 * A long name typed that matches a long name someone is using now: the name wraps within its
 * row, and both marks still fit beside it.
 */
export const TypingALongNameOnTheReceipt: Story = {
  args: {
    room: {
      status: 'online',
      receipt,
      people: [maximiliana, jeanBaptiste, bob],
      hereNow: [jeanBaptiste.id],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Your name' }),
      'Jean-Baptiste Emmanuel Zorg',
    );
    await expect(
      canvas.getByRole('button', { name: 'Jean-Baptiste Emmanuel Zorg, here now' }),
    ).toHaveAccessibleDescription('Same name');
  },
};

/** The same, on a small phone. */
export const TypingALongNameOnTheReceiptSmallPhone: Story = {
  ...TypingALongNameOnTheReceipt,
  globals: smallPhone,
};

/**
 * Join tapped with "Bob": a sheet rises asking whether you're the Bob on the receipt. It says you'd
 * show as "Bob 2" if you're someone else, with the number in slate-600, and advises an initial. "No"
 * joins at once as another Bob; ✕ goes back to the field, to change the name.
 */
export const IsThatYou: Story = {
  args: { room: { status: 'online', receipt, people: [alice, bob, carol], hereNow: [alice.id] } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Bob');
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    const sheet = canvas.getByRole('dialog', {
      name: "There's already a Bob on this receipt. Is that you?",
    });
    await expect(sheet).toBeVisible();
    await expect(canvas.getByText(/^If you're someone else/)).toHaveTextContent(
      "If you're someone else, you'll show as Bob 2.",
    );
    await expect(canvas.getByRole('button', { name: 'No, join as another Bob' })).toBeVisible();
    await expect(args.onJoinWithNewName).not.toHaveBeenCalled();
  },
};

/** The same, on a small phone. */
export const IsThatYouSmallPhone: Story = { ...IsThatYou, globals: smallPhone };

/**
 * Two Bobs are on the receipt already, shown as "Bob" and "Bob 2", and "Bob 2" typed: the sheet
 * asks about Bob 2, and joining as another Bob would show you as "Bob 3".
 */
export const IsThatYouWithANumber: Story = {
  args: {
    room: { status: 'online', receipt, people: [alice, bob, carol, secondBob], hereNow: [] },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Bob 2');
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    await expect(
      canvas.getByRole('dialog', {
        name: "There's already a Bob 2 on this receipt. Is that you?",
      }),
    ).toBeVisible();
    await expect(canvas.getByText(/^If you're someone else/)).toHaveTextContent(
      "If you're someone else, you'll show as Bob 3.",
    );
  },
};

/** The same, on a small phone. */
export const IsThatYouWithANumberSmallPhone: Story = {
  ...IsThatYouWithANumber,
  globals: smallPhone,
};

/** A long name on the receipt typed, on a small phone: the question, the advice and both answers wrap. */
export const IsThatYouLongNameSmallPhone: Story = {
  args: {
    room: { status: 'online', receipt, people: [maximiliana, jeanBaptiste, bob], hereNow: [] },
  },
  globals: smallPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Your name' }),
      'Maximiliana Konstantinopoulou-Papadimitriou',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    await expect(
      canvas.getByRole('button', {
        name: 'No, join as another Maximiliana Konstantinopoulou-Papadimitriou',
      }),
    ).toBeVisible();
  },
};

/**
 * Two people on the receipt share a name: the second is shown as "Bob 2", the number at the name's
 * size, in regular weight and slate-600. A screen reader hears "Bob 2".
 */
export const PeopleSharingAName: Story = {
  args: {
    room: { status: 'online', receipt, people: [alice, bob, carol, secondBob], hereNow: [] },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Bob 2' })).toHaveTextContent('Bob 2');
  },
};

/** The same, on a small phone. */
export const PeopleSharingANameSmallPhone: Story = {
  ...PeopleSharingAName,
  globals: smallPhone,
};

/**
 * "Bob 2" typed: Bob 2's row is marked "Same name", and its number stays slate-600 on the row's
 * tint.
 */
export const TypingANameWithANumber: Story = {
  args: {
    room: { status: 'online', receipt, people: [alice, bob, carol, secondBob], hereNow: [] },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Bob 2');
    await expect(canvas.getByRole('button', { name: 'Bob 2' })).toHaveAccessibleDescription(
      'Same name',
    );
  },
};

/** Join tapped with no name: it's refused beside the field. */
export const NoNameTyped: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    scheduler.advance(args.config.refusalGapMs);
    await waitFor(() =>
      expect(canvas.getByRole('textbox', { name: 'Your name' })).toHaveAccessibleDescription(
        "There's no name yet. Type your name to join.",
      ),
    );
    await expect(args.onJoinWithNewName).not.toHaveBeenCalled();
  },
};

/** Long names wrap within their rows, on a small phone, and a long restaurant name in its line. */
export const LongNamesSmallPhone: Story = {
  args: {
    room: {
      status: 'online',
      receipt: { ...receipt, title: 'Trattoria Luigi del Porto Vecchio' },
      people: [maximiliana, jeanBaptiste, bob],
      hereNow: [jeanBaptiste.id],
    },
  },
  globals: smallPhone,
};

/** "Remember my name on this phone" ticked, with a name typed: joining remembers it. */
export const RememberMyNameTicked: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Big Mac Mia');
    const box = canvas.getByRole('checkbox', { name: 'Remember my name on this phone' });
    await userEvent.click(box);
    await expect(box).toBeChecked();
  },
};

/** The same, on a small phone. */
export const RememberMyNameTickedSmallPhone: Story = {
  ...RememberMyNameTicked,
  globals: smallPhone,
};

/**
 * This phone remembers "Big Mac Mia" from another receipt, and hasn't joined this one: it asks
 * first, with focus on the question.
 */
export const RememberedName: Story = {
  args: { rememberedName: 'Big Mac Mia' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Join as Big Mac Mia?' }),
    ).toHaveFocus();
  },
};

/** The same, on a small phone. */
export const RememberedNameSmallPhone: Story = { ...RememberedName, globals: smallPhone };

/** A long name remembered wraps in the heading, the card and the button. */
export const RememberedLongName: Story = {
  args: { rememberedName: 'Maximiliana Konstantinopoulou-Papadimitriou' },
};

/** The same, on a small phone. */
export const RememberedLongNameSmallPhone: Story = {
  ...RememberedLongName,
  globals: smallPhone,
};

/** "Yes, join as Big Mac Mia" tapped: nobody on the receipt has it, so it joins, remembering it. */
export const RememberedNameJoined: Story = {
  args: { rememberedName: 'Big Mac Mia' },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Yes, join as Big Mac Mia' }));
    await expect(args.onJoinWithNewName).toHaveBeenCalledWith('Big Mac Mia', 'remember');
  },
};

/** Offline, asked about the name remembered: the note says so, as on "Who are you?". */
export const RememberedNameOffline: Story = {
  args: {
    rememberedName: 'Big Mac Mia',
    room: { status: 'offline', receipt, people: [alice, bob, carol] },
  },
};

/** The same, on a small phone. */
export const RememberedNameOfflineSmallPhone: Story = {
  ...RememberedNameOffline,
  globals: smallPhone,
};

/**
 * Reconnecting, asked about the name remembered. No names are listed, so it says only that it's
 * reconnecting.
 */
export const RememberedNameReconnecting: Story = {
  args: {
    rememberedName: 'Big Mac Mia',
    room: {
      status: 'reconnecting',
      receipt,
      people: [alice, bob, carol],
      hereAMomentAgo: [alice.id],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(/^Reconnecting\.$/u);
  },
};

/** The same, on a small phone. */
export const RememberedNameReconnectingSmallPhone: Story = {
  ...RememberedNameReconnecting,
  globals: smallPhone,
};

/** The `RememberedNameUnreachable` story's own scheduler. */
const rememberedNameUnreachableScheduler = fakeScheduler();

/** The `RememberedNameUnreachableSmallPhone` story's own scheduler. */
const rememberedNameUnreachableSmallPhoneScheduler = fakeScheduler();

/**
 * Opened offline on a phone that has held this receipt before, and remembers a name: the question
 * shows once the room hasn't answered in time, saying it can't reach the receipt.
 */
export const RememberedNameUnreachable: Story = {
  args: {
    rememberedName: 'Big Mac Mia',
    room: { status: 'connecting', receipt, people: [alice, bob, carol] },
    scheduler: rememberedNameUnreachableScheduler,
  },
  play: async ({ canvas, args }) => {
    await screenWaiting(rememberedNameUnreachableScheduler);
    rememberedNameUnreachableScheduler.advance(args.config.offlineAfterMs);
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(/^We can't reach the receipt/u),
    );
  },
};

/** The same, on a small phone. */
export const RememberedNameUnreachableSmallPhone: Story = {
  args: {
    ...RememberedNameUnreachable.args,
    scheduler: rememberedNameUnreachableSmallPhoneScheduler,
  },
  globals: smallPhone,
  play: async ({ canvas, args }) => {
    await screenWaiting(rememberedNameUnreachableSmallPhoneScheduler);
    rememberedNameUnreachableSmallPhoneScheduler.advance(args.config.offlineAfterMs);
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(/^We can't reach the receipt/u),
    );
  },
};

/**
 * This phone remembers "Bob", and Bob is on the receipt: the screen asks up front whether you're
 * that Bob, showing him as the receipt does, with "Yes, I'm that Bob", "No, I'm a different Bob"
 * and "Use a different name".
 */
export const RememberedNameOnTheReceipt: Story = {
  args: { rememberedName: 'Bob' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', {
        level: 1,
        name: 'Bob is already on this receipt. Is that you?',
      }),
    ).toHaveFocus();
    await expect(canvas.getByRole('button', { name: "No, I'm a different Bob" })).toBeVisible();
  },
};

/** The same, on a small phone. */
export const RememberedNameOnTheReceiptSmallPhone: Story = {
  ...RememberedNameOnTheReceipt,
  globals: smallPhone,
};

/**
 * The same, while someone is using Bob on another phone: his circle is ringed in green, with a
 * dot, and a screen reader hears "Bob, here now".
 */
export const RememberedNameOnTheReceiptHereNow: Story = {
  args: {
    rememberedName: 'Bob',
    room: { status: 'online', receipt, people: [alice, bob, carol], hereNow: [bob.id] },
  },
};

/** The same, on a small phone. */
export const RememberedNameOnTheReceiptHereNowSmallPhone: Story = {
  ...RememberedNameOnTheReceiptHereNow,
  globals: smallPhone,
};

/** A long name remembered that's on the receipt: the question and every answer wrap. */
export const RememberedLongNameOnTheReceiptSmallPhone: Story = {
  args: {
    rememberedName: 'Maximiliana Konstantinopoulou-Papadimitriou',
    room: { status: 'online', receipt, people: [maximiliana, jeanBaptiste, bob], hereNow: [] },
  },
  globals: smallPhone,
};

/** The phone remembers "Bob 2", and the receipt shows two Bobs: the screen asks about Bob 2. */
export const RememberedNameSharedOnTheReceipt: Story = {
  args: {
    rememberedName: 'Bob 2',
    room: { status: 'online', receipt, people: [alice, bob, carol, secondBob], hereNow: [] },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', {
        level: 1,
        name: 'Bob 2 is already on this receipt. Is that you?',
      }),
    ).toHaveFocus();
    await expect(canvas.getByRole('button', { name: "Yes, I'm that Bob 2" })).toBeVisible();
  },
};

/** The same, on a small phone. */
export const RememberedNameSharedOnTheReceiptSmallPhone: Story = {
  ...RememberedNameSharedOnTheReceipt,
  globals: smallPhone,
};

/**
 * "No, I'm a different Bob" tapped: "Who are you?" opens with "Bob" in the field and focus on it,
 * since typing the name to join with is what comes next. Bob's row is marked "Same name".
 */
export const RememberedNameDifferentPerson: Story = {
  args: { rememberedName: 'Bob' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: "No, I'm a different Bob" }));
    const field = canvas.getByRole('textbox', { name: 'Your name' });
    await waitFor(() => expect(field).toHaveFocus());
    await expect(field).toHaveValue('Bob');
    await expect(canvas.getByRole('button', { name: 'Bob' })).toHaveAccessibleDescription(
      'Same name',
    );
  },
};

/** The same, on a small phone. */
export const RememberedNameDifferentPersonSmallPhone: Story = {
  ...RememberedNameDifferentPerson,
  globals: smallPhone,
};

/**
 * "Use a different name" tapped: "Who are you?" opens, with focus on its heading, so a phone's
 * keyboard doesn't rise over the names to choose from.
 */
export const UseADifferentName: Story = {
  args: { rememberedName: 'Big Mac Mia' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Use a different name' }));
    await expect(canvas.getByRole('heading', { level: 1, name: 'Who are you?' })).toHaveFocus();
    await expect(canvas.getByRole('textbox', { name: 'Your name' })).toHaveValue('');
  },
};

/** The same, on a small phone. */
export const UseADifferentNameSmallPhone: Story = { ...UseADifferentName, globals: smallPhone };

type ChangingRoomProps = Omit<Parameters<typeof JoiningScreen>[0], 'room'> & {
  /** The people on the receipt as the screen opens. */
  readonly before: readonly Participant[];
  /** The people on the receipt once another phone's change arrives. */
  readonly after: readonly Participant[];
  /** When it arrives: once its story lets it. */
  readonly arrives: ReturnType<typeof fakeScheduler>;
};

/**
 * The screen online, with `before` on the receipt until another phone's change arrives, which
 * leaves `after`. It arrives as a change from the room does, not as a transition.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a fake scheduler's `advance` moves its own time on.
function ChangingRoom({ before, after, arrives, ...props }: ChangingRoomProps) {
  const [people, setPeople] = useState(before);
  useEffect(() => arrives.after(1, () => setPeople(after)), [arrives, after]);
  const room: JoiningRoom = { status: 'online', receipt, people, hereNow: [] };
  return <JoiningScreen {...props} room={room} />;
}

/** Lets another phone's change arrive in a `ChangingRoom` story, once the screen is waiting for it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a fake scheduler's `advance` moves its own time on.
async function letItArrive(arrives: ReturnType<typeof fakeScheduler>) {
  await screenWaiting(arrives);
  arrives.advance(1);
}

const dana = participantNamed('Dana', 3);

/** The `SomeoneAddedBelow` story's own scheduler. */
const addedBelow = fakeScheduler();

/**
 * Dana joins on another phone, after everyone else: her name fades in below the others, and
 * nothing else moves. Rerun the story to watch it again.
 */
export const SomeoneAddedBelow: Story = {
  render: (args) => (
    <ChangingRoom
      {...args}
      before={[alice, bob, carol]}
      after={[alice, bob, carol, dana]}
      arrives={addedBelow}
    />
  ),
  play: async ({ canvas }) => {
    await letItArrive(addedBelow);
    await expect(await canvas.findByRole('button', { name: 'Dana' })).toBeVisible();
  },
};

/** The `SomeoneLandsAbove` story's own scheduler. */
const landsAbove = fakeScheduler();

/**
 * Carol joined at the same moment as Dana, on a phone this one heard from later, so her name lands
 * above Dana's: it fades in, and Dana's row slides down to make room. Rerun the story to watch it
 * again.
 */
export const SomeoneLandsAbove: Story = {
  render: (args) => (
    <ChangingRoom
      {...args}
      before={[alice, bob, dana]}
      after={[alice, bob, carol, dana]}
      arrives={landsAbove}
    />
  ),
  play: async ({ canvas }) => {
    await letItArrive(landsAbove);
    await expect(await canvas.findByRole('button', { name: 'Carol' })).toBeVisible();
  },
};

/** The `SomeoneRemoved` story's own scheduler. */
const removed = fakeScheduler();

/**
 * Someone on another phone removes Bob: his name fades out, and the room it leaves stays, so
 * Carol's name doesn't move under a finger about to tap it. Tapping outside the names, or
 * a scroll once it ends, closes it, sliding Carol's name up. Rerun the story to watch it again.
 */
export const SomeoneRemoved: Story = {
  render: (args) => (
    <ChangingRoom {...args} before={[alice, bob, carol]} after={[alice, carol]} arrives={removed} />
  ),
  play: async ({ canvas }) => {
    await letItArrive(removed);
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Bob' })).toBeNull());
    await expect(canvas.getByRole('button', { name: 'Carol' })).toBeVisible();
  },
};

/** The `SomeoneRemovedOffTheScreen` story's own scheduler. */
const removedOffTheScreen = fakeScheduler();

/**
 * On a small phone, with a list longer than the screen, someone on another phone removes Mateus,
 * the last name, which is off the screen: the room he leaves closes at once, since nobody can see
 * it, so the page ends with Lucía's name.
 */
export const SomeoneRemovedOffTheScreenSmallPhone: Story = {
  render: (args) => (
    <ChangingRoom
      {...args}
      before={[alice, bob, carol, ...theRestOfTheTable]}
      after={[alice, bob, carol, ...theRestOfTheTable.slice(0, -1)]}
      arrives={removedOffTheScreen}
    />
  ),
  globals: smallPhone,
  play: async ({ canvas, canvasElement }) => {
    await letItArrive(removedOffTheScreen);
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Mateus' })).toBeNull());
    await waitFor(() => expect(canvasElement.querySelector('[data-gap]')).toBeNull());
  },
};

/** The `FirstNameArrives` story's own scheduler. */
const firstNameArrives = fakeScheduler();

/**
 * Nobody is on the receipt yet, until Alice joins on another phone: "No one's on this receipt yet"
 * gives way to the names to choose from, with hers fading in. Rerun the story to watch it again.
 */
export const FirstNameArrives: Story = {
  render: (args) => (
    <ChangingRoom {...args} before={[]} after={[alice]} arrives={firstNameArrives} />
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("No one's on this receipt yet, so you'll be the first."),
    ).toBeVisible();
    await letItArrive(firstNameArrives);
    await expect(await canvas.findByRole('button', { name: 'Alice' })).toBeVisible();
  },
};
