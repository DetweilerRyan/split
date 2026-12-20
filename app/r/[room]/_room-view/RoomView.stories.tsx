import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, within } from 'storybook/test';

import { whenTakesTaps } from '@/components/ui/tapGuard';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { storedDetails } from '@/domain/receipt/roomSnapshot.testing';
import { roomIdSchema } from '@/domain/room/roomId';
import { peoplePath, personPath, roomPath } from '@/domain/room/roomPath';
import { fakeDevice } from '@/sync/deviceStorage.testing';
import {
  type StoredItem,
  type StoredRoom,
  participantNamed,
  storeHolding,
} from '@/sync/receiptStore.testing';
import { createRememberedName } from '@/sync/rememberedName';
import { createSavedIdentity, savedIdentityKey } from '@/sync/savedIdentity';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { fakeAnimationFrames } from './animationFrames.testing';
import type { RateFetcher } from './exchangeRateState';
import { fakeRateFetcher } from './exchangeRateState.testing';
import { fakePageHide } from './pageHide.testing';
import { fakeHistory, fakePagePlace } from './roomPages.testing';
import { type RoomViewDeps, RoomView } from './RoomView';
import { type RoomSlotsConfig, roomSlots } from './RoomView.slots';
import { fakeViewerLocale } from './viewerLocale.testing';

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');

const ryan = participantNamed('Ryan', 0);
const sam = participantNamed('Sam', 1);
const jo = participantNamed('Jo', 2);

/** 2026-03-07 at 19:45 UTC, the time the panel's clock stands at. */
function now() {
  return 1_772_912_700_000;
}

/** Who you are, told to the room's peers. A story has no peers to tell. */
function tellPeers() {}

/** How long the room's toast stays up, as the stories set it. */
const TOAST_MS = 5000;

/** The values the room's slots' components take, as the stories set them. */
const slotsConfig: RoomSlotsConfig = {
  full: { mostPhones: 10 },
  statusSettlesMs: 2000,
  refusalGapMs: 100,
  joining: { refusalGapMs: 100, progressAfterMs: 400, offlineAfterMs: 5000, statusSettlesMs: 2000 },
  shortLinkKeeps: 8,
};

type RoomProps = {
  /** What the room holds, as peers store it. */
  readonly room: StoredRoom;
  /** The identity this device saved for the room, or `null` when it saved none. */
  readonly saved: Participant | null;
  /** Where the tip and rate panel gets exchange rates. */
  readonly rateFetcher: RateFetcher;
  /** The page of the room the tab opens at: the room's own path by default. */
  readonly path?: string;
};

/**
 * The room as its root binds it, over a store holding `room` and fakes of what the root binds to
 * the browser: the clipboard, the scheduler that times the toast and the bar's status, which stands
 * still, the device's storage, which holds `saved`, and the tab's history, which starts at `path`. Its slots are the root's own `roomSlots`,
 * with the panel's rates from `rateFetcher`. Each story starts from a room of its own, so a play
 * starts afresh.
 */
function BoundRoom({ room, saved, rateFetcher, path = roomPath(roomId) }: RoomProps) {
  const [bound] = useState(() => {
    const history = fakeHistory(path);
    const store = storeHolding(room);
    const device = fakeDevice(saved === null ? {} : { [savedIdentityKey(roomId)]: saved.id });
    const scheduler = fakeScheduler();
    const deps: RoomViewDeps = {
      connection: { store, setIdentity: tellPeers },
      clipboard: { writeText: () => Promise.resolve() },
      scheduler,
      savedIdentity: createSavedIdentity({ device }),
      rememberedName: createRememberedName({ device }),
      navigation: history.navigation,
      pagePlace: fakePagePlace().places,
    };
    const slots = roomSlots(
      roomId,
      { store, rateFetcher, now, scheduler, frames: fakeAnimationFrames() },
      slotsConfig,
    );
    return { deps, slots, history };
  });
  const shown = bound.history.usePath();
  return (
    <RoomView
      roomId={roomId}
      path={shown}
      origin="https://split.example"
      toastMs={TOAST_MS}
      slots={bound.slots}
      deps={bound.deps}
    />
  );
}

/** The dinner's details, as the room stores them. */
const details = {
  title: 'Trattoria Da Enzo',
  purchasedAt: '2026-03-06T19:30',
  mealType: 'Dinner',
  address: 'Via dei Genovesi 30, 00153 Roma',
  phone: '+39 06 581 2260',
  website: 'https://www.daenzoal29.com',
  currency: 'EUR',
  total: 45.8,
  cardTipEur: 3,
};

/** Online, with Ryan and Jo in the room besides you. */
const whoIsHere = {
  status: 'online',
  here: [
    { id: 'peer-1', name: 'Ryan', participantId: ryan.id },
    { id: 'peer-2', name: 'Jo', participantId: jo.id },
  ],
} as const;

/**
 * The dinner holding `items`, which Ryan, Sam and Jo split. `meta` adds to or changes its details,
 * by the names the room reads them by.
 */
function dinnerOf(
  items: readonly StoredItem[],
  meta: Readonly<Record<string, unknown>> = {},
): StoredRoom {
  return {
    meta: storedDetails({ ...details, ...meta }),
    participants: [ryan, sam, jo],
    items,
    whoIsHere,
  };
}

/** Some of the dinner claimed: one item each, one shared, and two no one has claimed. */
const partlyClaimed: readonly StoredItem[] = [
  { name: 'Margherita', en: 'Tomato and mozzarella pizza', eur: 12, claimedBy: [ryan] },
  { name: 'Diavola', en: 'Spicy salami pizza', eur: 13.5, claimedBy: [sam] },
  { name: 'Tiramisu', eur: 7.5, claimedBy: [ryan, jo] },
  { name: 'Vino della casa', en: 'House wine, half litre', eur: 10, claimedBy: [] },
  { name: 'Espresso', eur: 2.8, claimedBy: [] },
];

/** The same dinner with every item claimed. */
const fullyClaimed: readonly StoredItem[] = [
  { name: 'Margherita', en: 'Tomato and mozzarella pizza', eur: 12, claimedBy: [ryan] },
  { name: 'Diavola', en: 'Spicy salami pizza', eur: 13.5, claimedBy: [sam] },
  { name: 'Tiramisu', eur: 7.5, claimedBy: [ryan, jo] },
  { name: 'Vino della casa', en: 'House wine, half litre', eur: 10, claimedBy: [ryan, sam, jo] },
  { name: 'Espresso', eur: 2.8, claimedBy: [jo] },
];

/** The dinner as it's first shared: its items, unclaimed, and no one on the bill yet. */
const newRoom: StoredRoom = {
  meta: details,
  items: partlyClaimed.map((item) => ({ ...item, claimedBy: [] })),
  whoIsHere,
};

/** The dinner shown in dollars, at a rate looked up the day before. */
const inDollars = { displayCurrency: 'USD', rate: 1.0842, rateDate: '2026-03-06' };

const dishes = [
  [
    'Spaghettoni alla chitarra con vongole veraci e bottarga',
    'Thick spaghetti with clams and mullet roe',
  ],
  ['Carciofi alla giudia croccanti con mentuccia romana', 'Crisp fried artichokes with Roman mint'],
  [
    'Saltimbocca di vitello al vino bianco e salvia fresca',
    'Veal with prosciutto, white wine and sage',
  ],
  [
    'Rigatoni con la pajata e pecorino romano stagionato',
    'Rigatoni with veal intestine and aged pecorino',
  ],
  [
    'Fiori di zucca ripieni di mozzarella e alici',
    'Courgette flowers stuffed with mozzarella and anchovy',
  ],
  ['Abbacchio scottadito con patate al rosmarino', 'Grilled lamb chops with rosemary potatoes'],
  [
    'Puntarelle in salsa di acciughe, aglio e limone',
    'Chicory shoots in anchovy, garlic and lemon dressing',
  ],
  ['Coda alla vaccinara con sedano e cacao amaro', 'Oxtail stew with celery and bitter cocoa'],
  ['Supplì al telefono con ragù di manzo', 'Fried rice balls with beef ragù and mozzarella'],
  ['Crostata di visciole e ricotta di pecora', 'Sour cherry and sheep ricotta tart'],
] as const;

const portions = ['per il tavolo', 'porzione doppia', 'senza glutine', 'da asporto'];

/** Who claims each of the long receipt's items, in turn: Ryan, Sam, Jo, or no one. */
const claimers = [[ryan], [sam], [jo], []] as const;

/**
 * Forty items with long names, as a big table's receipt has: each dish in four portions, claimed in
 * turn by Ryan, Sam, Jo or no one. The receipt prints no total, so none is checked against them.
 */
const longReceipt: readonly StoredItem[] = portions.flatMap((portion, round) =>
  dishes.map(([name, en], index) => ({
    name: `${name}, ${portion}`,
    en,
    eur: 8 + ((index * 7 + round * 3) % 17) + 0.5 * (round % 2),
    claimedBy: claimers[(index + round) % claimers.length] ?? [],
  })),
);

// The panel's fields keep what's typed when the page hides, so they need the page's hiding,
// which the room's root provides. The story provides a fake in its place.
const { wrapper: PageHide } = fakePageHide();

// Amounts and times are written in the viewer's locale and time zone, which the room's root
// provides. The story provides fixed ones, en-US and UTC, in their place.
const { wrapper: ViewerLocale } = fakeViewerLocale();

const smallPhone = { viewport: { value: 'smallPhone', isRotated: false } };

const meta = {
  component: BoundRoom,
  decorators: [
    (Story) => (
      <PageHide>
        <ViewerLocale>
          <Story />
        </ViewerLocale>
      </PageHide>
    ),
  ],
  args: {
    room: dinnerOf(partlyClaimed),
    saved: sam,
    rateFetcher: fakeRateFetcher({
      cached: { rate: 1.0842, date: '2026-03-06' },
      fresh: { rate: 1.0871, date: '2026-03-07' },
    }),
  },
  // The room spans the page, so it renders without Storybook's padding.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof BoundRoom>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A phone that hasn't said who it is: the joining screen, in place of the room, with Ryan and Jo
 * here now.
 */
export const NotJoinedYet: Story = {
  args: { room: dinnerOf(partlyClaimed), saved: null },
};

/** A new room, with no one on the bill yet: joining with a new name shows the room as them. */
export const JoiningWithANewName: Story = {
  args: { room: newRoom, saved: null },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Your name' }), 'Priya');
    await userEvent.click(canvas.getByRole('button', { name: 'Join' }));
    const bar = await canvas.findByRole('banner');
    await expect(within(bar).getByRole('button', { name: 'Priya' })).toBeVisible();
  },
};

/** Sam's view of a dinner partly claimed. */
export const PartlyClaimed: Story = {};

/** The same on a 320px phone. */
export const PartlyClaimedSmallPhone: Story = { globals: smallPhone };

/** A second Sam at the table, who joined after the first, so the room shows them as "Sam 2". */
const secondSam = participantNamed('Sam', 3, 2);

/**
 * Two people share a name: the second Sam is shown as "Sam 2" in the bar, on the claim chips,
 * where an item is split, and on the totals, the number at the name's size, in regular weight and
 * slate-600. Sam 2's view.
 */
export const SharedName: Story = {
  args: {
    room: {
      ...dinnerOf([
        { name: 'Margherita', en: 'Tomato and mozzarella pizza', eur: 12, claimedBy: [sam] },
        { name: 'Diavola', en: 'Spicy salami pizza', eur: 13.5, claimedBy: [secondSam] },
        { name: 'Tiramisu', eur: 7.6, claimedBy: [sam, secondSam, ryan] },
      ]),
      participants: [ryan, sam, jo, secondSam],
    },
    saved: secondSam,
  },
};

/** The same on a 320px phone. */
export const SharedNameSmallPhone: Story = { ...SharedName, globals: smallPhone };

/** Every item claimed, so each person's share is settled. */
export const FullyClaimed: Story = {
  args: { room: dinnerOf(fullyClaimed) },
};

/** The receipt in euros, and each share converted to dollars at a looked-up rate. */
export const Converted: Story = {
  args: { room: dinnerOf(partlyClaimed, inDollars) },
};

/** The same on a 320px phone, where the rate's date stays on one line. */
export const ConvertedSmallPhone: Story = { ...Converted, globals: smallPhone };

/** Refreshing the rate fails, as offline: the panel keeps the day-old rate, and says so. */
export const RateRefreshFailed: Story = {
  args: {
    room: dinnerOf(partlyClaimed, inDollars),
    rateFetcher: fakeRateFetcher({ cached: { rate: 1.0842, date: '2026-03-06' }, fresh: null }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }));
    // The menu, and then the panel, have just appeared: each takes a tap once it has settled.
    const open = await canvas.findByRole('menuitem', { name: 'Tip and exchange rate' });
    await whenTakesTaps(open);
    await userEvent.click(open);
    const refresh = await canvas.findByRole('button', { name: 'Refresh' });
    await whenTakesTaps(refresh);
    await userEvent.click(refresh);
    await expect(
      await canvas.findByText("Couldn't refresh – showing the rate from 2026-03-06."),
    ).toBeVisible();
  },
};

/** Offline, having been alone in the room. */
export const Offline: Story = {
  args: { room: { ...dinnerOf(partlyClaimed), whoIsHere: { status: 'offline', wereHere: [] } } },
};

/** Reconnecting after the connection dropped, still counting who was here. */
export const Reconnecting: Story = {
  args: {
    room: { ...dinnerOf(partlyClaimed), whoIsHere: { ...whoIsHere, status: 'reconnecting' } },
  },
};

/**
 * Turned away by a full room: only the message shows, not the receipt the phone holds, whose
 * claims couldn't reach the table.
 */
export const Full: Story = {
  args: { room: { ...dinnerOf(partlyClaimed), whoIsHere: { status: 'full' } } },
};

/**
 * Values a peer stored that don't decode: an item's price, both tips, the total and the rate's day.
 * The totals count each as 0, and the summary and every person's card say so.
 */
export const UnreadableValues: Story = {
  args: {
    room: dinnerOf(
      [
        ...partlyClaimed,
        { name: 'Coperto', en: 'Cover charge', eur: 'two euros fifty per person', claimedBy: [] },
      ],
      {
        ...inDollars,
        cardTipEur: 'three euros',
        cashTipEur: 'a few coins',
        total: 'about fifty',
        rateDate: 'last week',
      },
    ),
  },
};

/** The same on a 320px phone, where the unreadable price wraps between its words. */
export const UnreadableValuesSmallPhone: Story = { ...UnreadableValues, globals: smallPhone };

/** A big table's receipt: forty items with long names. */
export const LongReceipt: Story = {
  args: {
    room: dinnerOf(longReceipt, {
      title: 'Ristorante Pizzeria Al Vecchio Mulino di Trastevere',
      total: '',
    }),
  },
};

/** The same long receipt on a 320px phone. */
export const LongReceiptSmallPhone: Story = { ...LongReceipt, globals: smallPhone };

/** The tip and rate panel above the items, which can still be claimed. */
export const TipAndRateOpen: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More actions' }));
    // The menu has just appeared, so it takes a tap once it has settled.
    const open = await canvas.findByRole('menuitem', { name: 'Tip and exchange rate' });
    await whenTakesTaps(open);
    await userEvent.click(open);
    await expect(
      await canvas.findByRole('heading', { name: 'Tip and exchange rate' }),
    ).toBeVisible();
  },
};

/** The same on a 320px phone. */
export const TipAndRateOpenSmallPhone: Story = { ...TipAndRateOpen, globals: smallPhone };

/**
 * Who had the meal, under the heading, leads to the People page, which shows in place of the room;
 * a person's row leads to their page, and Back returns the way it came, to the room.
 */
export const ToThePeoplePageAndBack: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('link', { name: 'People on this bill' }));
    await expect(
      await canvas.findByRole('heading', { level: 1, name: 'People on this bill' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('banner')).toBeNull();
    // Each page has just appeared, so its links take a tap once it has settled.
    const jo = canvas.getByRole('link', { name: 'Jo' });
    await whenTakesTaps(jo);
    await userEvent.click(jo);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Jo' })).toBeVisible();
    const backToPeople = canvas.getByRole('button', { name: 'Back' });
    await whenTakesTaps(backToPeople);
    await userEvent.click(backToPeople);
    await expect(
      await canvas.findByRole('heading', { level: 1, name: 'People on this bill' }),
    ).toBeVisible();
    const backToRoom = canvas.getByRole('button', { name: 'Back' });
    await whenTakesTaps(backToRoom);
    await userEvent.click(backToRoom);
    await expect(await canvas.findByRole('banner')).toBeVisible();
  },
};

/** The People page, opened from its own link. */
export const PeoplePage: Story = { args: { path: peoplePath(roomId) } };

/** The same on a 320px phone. */
export const PeoplePageSmallPhone: Story = { ...PeoplePage, globals: smallPhone };

/** Jo's page, opened from its own link. */
export const PersonPage: Story = { args: { path: personPath(roomId, jo.id) } };

/** "Change who you are", from your name in the bar: the people to pick from, and the way to People. */
export const ChangeWhoYouAre: Story = {
  play: async ({ canvas, userEvent }) => {
    const bar = canvas.getByRole('banner');
    await userEvent.click(within(bar).getByRole('button', { name: /^Sam/ }));
    await expect(
      await canvas.findByRole('dialog', { name: 'Who are you on this bill?' }),
    ).toBeVisible();
  },
};
