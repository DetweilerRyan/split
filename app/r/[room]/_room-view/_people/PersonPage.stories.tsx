import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { type ComponentProps, useEffect, useState } from 'react';
import { expect, fn, waitFor } from 'storybook/test';

import type { Participant } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import {
  PEOPLE_HREF,
  anneMarie,
  bartholomew,
  fivePeople,
  secondBob,
  smallPhone,
  connectionFor,
  offline,
  reconnecting,
} from './people.testing';
import { PersonPage } from './PersonPage';

/** The letter on the page's circle, which is drawn, and hidden from screen readers. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Storybook gives the story its DOM element, which is mutable, to read only.
function circleLetter(canvasElement: HTMLElement) {
  return canvasElement.querySelector('[data-initial]')?.getAttribute('data-initial');
}

/** Stands still until a story lets a refusal's gap pass. */
const scheduler = fakeScheduler();

/** Stands still until a story lets another phone's change arrive. */
const anotherPhone = fakeScheduler();

/** How long after the page opens another phone's change arrives, once a story lets it. */
const CHANGE_AFTER_MS = 1000;

/**
 * The page as the room shows it, while another phone changes the people to `later` once
 * `anotherPhone` passes `CHANGE_AFTER_MS`.
 */
function ChangedOnAnotherPhone({
  later,
  ...args
}: ComponentProps<typeof PersonPage> & { readonly later: readonly Participant[] }) {
  const [participants, setParticipants] = useState(args.participants);
  useEffect(() => anotherPhone.after(CHANGE_AFTER_MS, () => setParticipants(later)), [later]);
  return <PersonPage {...args} participants={participants} />;
}

const meta = {
  component: PersonPage,
  args: {
    participants: fivePeople,
    id: bartholomew.id,
    roomAnswered: true,
    youId: anneMarie.id,
    onBack: fn(),
    onRename: fn(),
    onRemove: fn(),
    peopleHref: PEOPLE_HREF,
    scheduler,
    refusalGapMs: 100,
    connection: connectionFor(fakeScheduler()),
  },
  globals: smallPhone,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof PersonPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Bartholomew's page as it opens, on a small phone: his long name wraps in the bar, his circle, "B"
 * in his colour, sits beside the field, which holds his name, not focused, so no keyboard, and
 * Remove from the bill is at the bottom.
 */
export const Plain: Story = {};

/** The same, on a 390px phone. */
export const PlainOnAPhone: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
};

/** Your own page: "You, on this phone" under the name in the bar. */
export const Yours: Story = { args: { id: anneMarie.id } };

/**
 * The field tapped and "Tolly" typed: the keyboard would be up, with Remove under it. The circle
 * keeps "B", the saved name's, until Save, as the bar keeps his name.
 */
export const Typing: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Tolly');
    await expect(field).toHaveFocus();
    await expect(circleLetter(canvasElement)).toBe('B');
  },
};

/** Bob 2's page: the circle shows "B", as Bob's does, and the bar's "Bob 2" tells them apart. */
export const SecondBob: Story = { args: { id: secondBob.id } };

/**
 * Bartholomew, added first, renamed "Bob": by join order he'd show as "Bob", and the Bob already
 * here as "Bob 2" (#401).
 */
export const SharedNameAddedEarlier: Story = {
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'They’ll show as Bob, and the Bob already here as Bob 2. An initial, like “Bob M.”, helps.',
    );
  },
};

/** Your own name changed to "Bob": you'd show as "Bob 3", worded for you. */
export const YourNameShared: Story = {
  args: { id: anneMarie.id },
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Bob');
    await expect(field).toHaveAccessibleDescription(
      'You’ll show as Bob 3. An initial, like “Bob M.”, helps.',
    );
  },
};

/** Save pressed with the field empty: refused under it, and Bartholomew keeps his name. */
export const EmptyNameRefused: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    scheduler.advance(args.refusalGapMs);
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription("There's no name yet. Type a name to save it."),
    );
    await expect(args.onRename).not.toHaveBeenCalled();
  },
};

/** A new name, then the keyboard's Done: saved, trimmed. */
export const Saved: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.type(field, ' Bart {Enter}');
    await expect(args.onRename).toHaveBeenCalledWith(bartholomew.id, 'Bart');
  },
};

/** Back with a name typed and not saved: it leaves, discarding it, without asking. */
export const BackDiscards: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Name' }), ' Jr.');
    await userEvent.click(canvas.getByRole('button', { name: 'Back' }));
    await expect(args.onBack).toHaveBeenCalledOnce();
    await expect(args.onRename).not.toHaveBeenCalled();
  },
};

/** Remove from the bill pressed: asked in its place, before anything is removed. */
export const AskingToRemove: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Remove from the bill' }));
    await expect(
      canvas.getByRole('group', {
        name: `Remove ${bartholomew.name} from the bill? Their claims go too, and can’t be brought back.`,
      }),
    ).toBeVisible();
    await expect(args.onRemove).not.toHaveBeenCalled();
  },
};

/** The only person on the bill, who can't be removed, since a bill needs someone. */
export const OnlyPerson: Story = {
  args: { participants: [bartholomew], youId: bartholomew.id },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Remove from the bill' })).toBeNull();
  },
};

/**
 * Renamed "Robert" on another phone before anything was typed here: the field, the bar and the
 * circle, now "R", just follow.
 */
export const RenamedOnAnotherPhone: Story = {
  render: (args) => (
    <ChangedOnAnotherPhone
      {...args}
      later={fivePeople.map((person) =>
        person.id === bartholomew.id ? { ...person, name: 'Robert' } : person,
      )}
    />
  ),
  play: async ({ canvas, canvasElement }) => {
    anotherPhone.advance(CHANGE_AFTER_MS);
    await waitFor(() =>
      expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveValue('Robert'),
    );
    await expect(circleLetter(canvasElement)).toBe('R');
  },
};

/**
 * Renamed "Robert" on another phone while "Bart" was typed here: the field keeps "Bart", and the
 * line says what happened, and that saving replaces it. The bar and the circle show the saved
 * name, now "Robert".
 */
export const RenamedOnAnotherPhoneWhileTyping: Story = {
  render: (args) => (
    <ChangedOnAnotherPhone
      {...args}
      later={fivePeople.map((person) =>
        person.id === bartholomew.id ? { ...person, name: 'Robert' } : person,
      )}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Bart');
    anotherPhone.advance(CHANGE_AFTER_MS);
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(
        'Renamed to “Robert” on another phone. Saving replaces it with yours.',
      ),
    );
    await expect(field).toHaveValue('Bart');
  },
};

/** Removed on another phone while the page was open: said so, with the way to who's on the bill. */
export const RemovedOnAnotherPhone: Story = {
  render: (args) => (
    <ChangedOnAnotherPhone
      {...args}
      later={fivePeople.filter((person) => person.id !== bartholomew.id)}
    />
  ),
  play: async ({ canvas }) => {
    anotherPhone.advance(CHANGE_AFTER_MS);
    await waitFor(() =>
      expect(canvas.getAllByRole('status').at(-1)).toHaveTextContent(
        `${bartholomew.name} was removed from the bill on another phone.`,
      ),
    );
    await expect(canvas.getByRole('link', { name: 'See who’s on this bill' })).toHaveAttribute(
      'href',
      PEOPLE_HREF,
    );
  },
};

/** An old link, to someone not on the bill when the page opened. */
export const NotOnTheBill: Story = {
  args: { id: participantNamed('Zoe', 9).id },
};

/**
 * A link to someone this phone doesn't list, opened before it has heard from the room: it can't
 * tell yet whether they're on the bill, so it says so, and shows them once the room answers.
 */
export const NotHeardFromTheRoomYet: Story = {
  args: { id: participantNamed('Zoe', 9).id, roomAnswered: false },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('This phone hasn’t heard from the room yet, so it can’t show this person.'),
    ).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'See who’s on this bill' })).toBeVisible();
  },
};

/** A link whose last part names nobody, as when it was cut short. */
export const NamesNobody: Story = {
  args: { id: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('This person isn’t on this bill.')).toBeVisible();
  },
};

/**
 * Offline, as the room's bar shows it: the strip under the bar says changes will sync when the
 * phone reconnects, and a screen reader hears the room's status.
 */
export const Offline: Story = {
  args: { connection: connectionFor(fakeScheduler(), offline) },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('Offline. Your changes will sync when you reconnect.'),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Offline. 2 people were here. Your changes will sync when you reconnect.',
    );
  },
};

/**
 * Reconnecting: the strip under the bar says so quietly, since these pages have no faces or Share to
 * show it as the room does, and a screen reader hears it too.
 */
export const Reconnecting: Story = {
  args: { connection: connectionFor(fakeScheduler(), reconnecting) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Reconnecting.')).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Reconnecting. 2 people were here.');
  },
};
