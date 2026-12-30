import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { type Locator, userEvent } from 'vitest/browser';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';
import { participantNamed } from '@/sync/receiptStore.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { RoomLinkContext } from '../RoomLink';
import { PEOPLE_HREF, bob, connectionFor, fivePeople, secondBob } from './people.testing';
import { PersonPage } from './PersonPage';

/** How long a refusal stays empty before it's said again, as a test sets it. */
const REFUSAL_GAP_MS = 100;

const alice = participantNamed('Alice', 0);
const zoe = participantNamed('Zoe', 9);

type Shown = {
  readonly participants: readonly Participant[];
  readonly id?: ParticipantId | null;
  readonly roomAnswered?: boolean;
  readonly youId?: ParticipantId | null;
};

/**
 * The page of `id`, Bob's by default, on a phone that's heard from the room, with `rerender`,
 * which shows it again with the people another phone changed them to.
 */
async function renderPage({ participants, id = bob.id, roomAnswered = true, youId = null }: Shown) {
  const handlers = { onBack: vi.fn(), onRename: vi.fn(), onRemove: vi.fn() };
  const follow = vi.fn<(href: string) => void>();
  const scheduler = fakeScheduler();
  function pageOf(shown: Shown) {
    return (
      <RoomLinkContext value={follow}>
        <PersonPage
          participants={shown.participants}
          id={shown.id === undefined ? id : shown.id}
          roomAnswered={shown.roomAnswered ?? roomAnswered}
          youId={shown.youId === undefined ? youId : shown.youId}
          peopleHref={PEOPLE_HREF}
          scheduler={scheduler}
          refusalGapMs={REFUSAL_GAP_MS}
          connection={connectionFor(fakeScheduler())}
          {...handlers}
        />
      </RoomLinkContext>
    );
  }
  const screen = await render(pageOf({ participants }));
  return {
    screen,
    ...handlers,
    follow,
    scheduler,
    field: screen.getByRole('textbox', { name: 'Name' }),
    rerender: (shown: Shown) => screen.rerender(pageOf(shown)),
    button: (name: string) => userEvent.click(screen.getByRole('button', { name, exact: true })),
  };
}

/** What the page says about the person, in place of their form: the page's last status. */
function said(screen: { readonly getByRole: (role: 'status') => Locator }) {
  // The first status is the room's connection, under the bar.
  return screen.getByRole('status').last();
}

describe('PersonPage', () => {
  it('shows the person’s name as its heading, which takes focus, and in the field', async () => {
    const { screen, field } = await renderPage({ participants: [alice, bob] });
    const heading = screen.getByRole('heading', { level: 1, name: 'Bob' });
    await expect.element(heading).toHaveFocus();
    await expect.element(field).toHaveValue('Bob');
  });

  it('says on your own page that it’s you', async () => {
    const { screen } = await renderPage({ participants: [alice, bob], youId: bob.id });
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Bob You, on this phone' }))
      .toBeVisible();
  });

  it('renames them to the name typed, trimmed, on Save', async () => {
    const { field, button, onRename } = await renderPage({ participants: [alice, bob] });
    await userEvent.fill(field, '  Robert ');
    await button('Save');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(bob.id, 'Robert');
  });

  it('renames them on the keyboard’s Done', async () => {
    const { field, onRename } = await renderPage({ participants: [alice, bob] });
    await userEvent.fill(field, 'Robert');
    await userEvent.keyboard('{Enter}');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(bob.id, 'Robert');
  });

  it('leaves without renaming when the name is no different', async () => {
    const { field, button, onRename, onBack } = await renderPage({ participants: [alice, bob] });
    await userEvent.fill(field, ' Bob ');
    await button('Save');
    expect(onRename).not.toHaveBeenCalled();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it.each([
    ['empty', '   ', "There's no name yet. Type a name to save it."],
    ['without a letter or number', '--', 'A name needs a letter or a number. Add one to save it.'],
  ])('refuses a name %s, saying why beside the field, and keeps it', async (_case, typed, why) => {
    const { field, button, onRename, scheduler } = await renderPage({
      participants: [alice, bob],
    });
    await userEvent.fill(field, typed);
    await button('Save');
    scheduler.advance(REFUSAL_GAP_MS);
    await expect.element(field).toHaveAccessibleDescription(why);
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
    await expect.element(field).toHaveValue(typed);
    expect(onRename).not.toHaveBeenCalled();
  });

  it('advises, before saving, how someone renamed to a name someone else has will show', async () => {
    const { field } = await renderPage({ participants: [bob, alice], id: alice.id });
    await userEvent.fill(field, 'Bob');
    await expect
      .element(field)
      .toHaveAccessibleDescription('They’ll show as Bob 2. An initial, like “Bob M.”, helps.');
  });

  it('advises that renaming someone listed first to a later person’s name shows that person with the number', async () => {
    const { field } = await renderPage({ participants: [alice, bob], id: alice.id });
    await userEvent.fill(field, 'Bob');
    await expect
      .element(field)
      .toHaveAccessibleDescription(
        'They’ll show as Bob, and the Bob already here as Bob 2. An initial, like “Bob M.”, helps.',
      );
  });

  it('words the advice for you on your own page', async () => {
    const { field } = await renderPage({
      participants: [bob, alice],
      id: alice.id,
      youId: alice.id,
    });
    await userEvent.fill(field, 'Bob');
    await expect.element(field).toHaveAccessibleDescription(/^You’ll show as Bob 2\./);
  });

  it('follows a rename made on another phone while nothing is typed', async () => {
    const { field, rerender } = await renderPage({ participants: [alice, bob] });
    await rerender({ participants: [alice, { ...bob, name: 'Robert' }] });
    await expect.element(field).toHaveValue('Robert');
  });

  it('keeps what’s typed when another phone renames them, and says so under the field', async () => {
    const { field, rerender } = await renderPage({ participants: [alice, bob] });
    await userEvent.fill(field, 'Bobby');
    await rerender({ participants: [alice, { ...bob, name: 'Robert' }] });
    await expect.element(field).toHaveValue('Bobby');
    await expect
      .element(field)
      .toHaveAccessibleDescription(
        'Renamed to “Robert” on another phone. Saving replaces it with yours.',
      );
  });

  it('says who was removed on another phone while the page was open, with the way to People', async () => {
    const { screen, rerender, follow } = await renderPage({ participants: [alice, bob] });
    await rerender({ participants: [alice] });
    await expect
      .element(said(screen))
      .toHaveTextContent('Bob was removed from the bill on another phone.');
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Not on this bill' }))
      .toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'See who’s on this bill' }));
    expect(follow).toHaveBeenCalledExactlyOnceWith(PEOPLE_HREF);
  });

  it('says a person from a link isn’t on the bill, once the room has answered', async () => {
    const { screen } = await renderPage({ participants: [alice, bob], id: zoe.id });
    await expect.element(said(screen)).toHaveTextContent('This person isn’t on this bill.');
  });

  it('says it can’t tell yet before the room has answered, then shows them once it has', async () => {
    const { screen, rerender } = await renderPage({
      participants: [alice],
      roomAnswered: false,
    });
    await expect
      .element(said(screen))
      .toHaveTextContent(
        'This phone hasn’t heard from the room yet, so it can’t show this person.',
      );
    await rerender({ participants: [alice, bob], roomAnswered: true });
    await expect.element(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Bob');
  });

  it('says who was removed after it waited for the room and found them', async () => {
    const { screen, rerender } = await renderPage({ participants: [alice], roomAnswered: false });
    await rerender({ participants: [alice, bob], roomAnswered: true });
    await expect.element(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Bob');
    await rerender({ participants: [alice], roomAnswered: true });
    await expect
      .element(said(screen))
      .toHaveTextContent('Bob was removed from the bill on another phone.');
  });

  it('says who was removed by the name another phone gave them last', async () => {
    const { screen, rerender } = await renderPage({ participants: [alice, bob] });
    await rerender({ participants: [alice, { ...bob, name: 'Robert' }] });
    await rerender({ participants: [alice] });
    await expect
      .element(said(screen))
      .toHaveTextContent('Robert was removed from the bill on another phone.');
  });

  it('puts focus on “Finding them” when the page opens before the room has answered', async () => {
    const { screen } = await renderPage({ participants: [alice], roomAnswered: false });
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Finding them' }))
      .toHaveFocus();
  });

  it('leaves focus where it was when the room answers with the person, rather than taking it', async () => {
    const { screen, rerender } = await renderPage({ participants: [alice], roomAnswered: false });
    const back = screen.getByRole('button', { name: 'Back' });
    back.element().focus();
    await rerender({ participants: [alice, bob], roomAnswered: true });
    await expect.element(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Bob');
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Bob' })).not.toHaveFocus();
  });

  it('says a link naming nobody isn’t on the bill', async () => {
    const { screen } = await renderPage({ participants: [alice, bob], id: null });
    await expect.element(said(screen)).toHaveTextContent('This person isn’t on this bill.');
  });

  it('asks before removing, and removes them on Remove, showing nothing while the room leaves', async () => {
    const { screen, button, onRemove } = await renderPage({ participants: [alice, bob] });
    await button('Remove from the bill');
    await expect
      .element(screen.getByText(/^Remove Bob from the bill\?/))
      .toHaveTextContent(
        'Remove Bob from the bill? Their claims go too, and can’t be brought back.',
      );
    await button('Remove');
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(bob.id);
    await expect.element(screen.getByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('gives focus back to Remove when the question is cancelled', async () => {
    const { screen, button, onRemove } = await renderPage({ participants: [alice, bob] });
    await button('Remove from the bill');
    await button('Cancel');
    await expect
      .element(screen.getByRole('button', { name: 'Remove from the bill' }))
      .toHaveFocus();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('offers no Remove for the only person on the bill', async () => {
    const { screen } = await renderPage({ participants: [bob] });
    await expect
      .element(screen.getByRole('button', { name: 'Remove from the bill' }))
      .not.toBeInTheDocument();
  });

  it('leaves on Back, discarding what’s typed', async () => {
    const { field, button, onBack, onRename } = await renderPage({ participants: fivePeople });
    await userEvent.fill(field, 'Robert');
    await button('Back');
    expect(onBack).toHaveBeenCalledOnce();
    expect(onRename).not.toHaveBeenCalled();
  });

  it('shows the second Bob with his number', async () => {
    const { screen } = await renderPage({ participants: fivePeople, id: secondBob.id });
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Bob 2' })).toBeVisible();
  });
});
