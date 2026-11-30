import { act, use } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import * as Y from 'yjs';
import { ToastContext } from './Toast';
import { PRESETS } from '@/data/presets';
import { participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { roomIdSchema } from '@/domain/room/roomId';
import { parseRoomPath } from '@/sync/seedCodec';
import { ReceiptStore } from '@/sync/useReceiptStore';
import { type RoomSlots, RoomView } from './RoomView';
import { TOAST_MS } from './useToast';

// Each fake shows what RoomView gives it, and offers a button for each callback it's handed, so
// these tests check only how RoomView wires its slots and hooks together. Each slot's component
// and each hook has tests of its own, so what a hook does with a call is checked here only far
// enough to tell which handler the call reached. The identity and seed fakes keep a field's text
// as their state, as the real dialogs do, so a test can see whether it survives closing.
type PropsOf<Slot extends keyof RoomSlots> = RoomSlots[Slot] extends (props: infer Props) => unknown
  ? Readonly<Props>
  : never;

const roomId = roomIdSchema.parse('split-r1');
const plitvice = PRESETS.plitvice;

function FakeAppBar(props: PropsOf<'appBar'>) {
  return (
    <header className={props.className}>
      <h1>{props.title}</h1>
      <p>You are {props.you?.id ?? 'nobody'}</p>
      <p>{props.editing ? 'Editing' : 'Not editing'}</p>
      <button onClick={props.onIdentity}>Who am I</button>
      <button onClick={props.onEdit}>Edit</button>
      <button onClick={props.onShare}>Share</button>
      <button onClick={props.onDetails}>Details</button>
    </header>
  );
}

function FakeItems(props: PropsOf<'items'>) {
  return (
    <section aria-label="Items">
      <p>
        Items for {props.you?.id ?? 'nobody'},{' '}
        {props.mode.kind === 'editing' ? 'editing' : 'not editing'}
      </p>
      {props.mode.kind === 'editing' && props.mode.editor}
    </section>
  );
}

function FakeEditor(props: PropsOf<'editor'>) {
  return (
    <section aria-label="Edit receipt">
      <button onClick={() => props.notify('Rate unavailable')}>Notify</button>
    </section>
  );
}

function FakeSummary(props: PropsOf<'summary'>) {
  return (
    <section aria-label="Summary">
      <p>Summary of {props.snapshot.title}</p>
      <button onClick={props.onCopySummary}>Copy summary</button>
    </section>
  );
}

function FakePeople(props: PropsOf<'people'>) {
  return <p>Cards for {props.snapshot.participants.length} people</p>;
}

function FakeSeedCard(props: PropsOf<'seedCard'>) {
  return (
    <section aria-label="Seed card">
      <p>
        Seed for {props.participantCount} people, {props.itemCount} items
      </p>
      <button onClick={props.onOpen}>Seed / presets</button>
    </section>
  );
}

function FakeIdentityModal(props: PropsOf<'identityModal'>) {
  return (
    <dialog open aria-label="Identity">
      <FakeToast />
      <p>Picking among {props.participants.length} people</p>
      <input aria-label="Name" />
      <button onClick={() => props.onSelect(participantIdSchema.parse('p-sam'))}>Pick Sam</button>
      <button onClick={() => props.onAdd('Jamie')}>Join as Jamie</button>
      <button onClick={() => props.onRemove(participantIdSchema.parse('p-sam'))}>Remove Sam</button>
      <button onClick={props.onClose}>Close identity</button>
    </dialog>
  );
}

function FakeRestaurantModal(props: PropsOf<'restaurantModal'>) {
  return (
    <dialog open aria-label="Details">
      <FakeToast />
      <p>Details of {props.title}</p>
      <button onClick={props.onClose}>Close details</button>
    </dialog>
  );
}

function FakeShareModal(props: PropsOf<'shareModal'>) {
  return (
    <dialog open aria-label="Share">
      <FakeToast />
      <p>Link {props.url}</p>
      <button onClick={props.onCopy}>Copy link</button>
      <button onClick={props.onClose}>Close share</button>
    </dialog>
  );
}

function FakeSeedModal(props: PropsOf<'seedModal'>) {
  return (
    <dialog open aria-label="Seed">
      <FakeToast />
      <textarea aria-label="Seed text" />
      <button onClick={() => props.onImport(plitvice, true)}>Import Plitvice</button>
      <button onClick={() => props.onPreset(plitvice)}>Load Plitvice</button>
      <button onClick={props.onBlankRoom}>Blank room</button>
      <button onClick={props.onClose}>Close seed</button>
    </dialog>
  );
}

function FakeToast() {
  const { message, pause, resume } = use(ToastContext);
  return (
    <>
      {message !== '' && <output>{message}</output>}
      <button onClick={pause}>Pause toast</button>
      <button onClick={resume}>Resume toast</button>
    </>
  );
}

const fakeSlots: RoomSlots = {
  appBar: (props) => <FakeAppBar {...props} />,
  items: (props) => <FakeItems {...props} />,
  editor: (props) => <FakeEditor {...props} />,
  summary: (props) => <FakeSummary {...props} />,
  people: (props) => <FakePeople {...props} />,
  seedCard: (props) => <FakeSeedCard {...props} />,
  identityModal: (props) => <FakeIdentityModal {...props} />,
  restaurantModal: (props) => <FakeRestaurantModal {...props} />,
  shareModal: (props) => <FakeShareModal {...props} />,
  seedModal: (props) => <FakeSeedModal {...props} />,
  toast: <FakeToast />,
};

async function renderRoom(names: readonly string[] = ['Alex', 'Sam']) {
  const store = new ReceiptStore(new Y.Doc());
  store.setMeta('title', 'Trattoria Da Enzo');
  store.setMeta('currency', 'EUR');
  store.addItem('Pizza', '', 10);
  names.forEach((name) => store.addParticipant(name));
  const provider = { store, setIdentity: vi.fn() };
  const navigate = vi.fn<(path: string) => void>();
  const clipboard = { writeText: vi.fn<(text: string) => Promise<void>>(() => Promise.resolve()) };
  const services = { clipboard, navigate };
  const screen = await render(
    <RoomView roomId={roomId} provider={provider} slots={fakeSlots} services={services} />,
  );
  function button(name: string) {
    return userEvent.click(screen.getByRole('button', { name, exact: true }));
  }
  function dialog(name: string) {
    return screen.getByRole('dialog', { name });
  }
  return { screen, button, dialog, navigate, clipboard };
}

// Advances the fake timers inside React's `act`, so a clear they fire has rendered before the next
// check: otherwise a check that the message is still shown passes before React renders. Rendering
// and `userEvent` need no `act`, but advancing timers does. Like `vitest-browser-react`'s own `act`,
// it marks the page as an `act` environment only while it runs.
async function advanceTimers(ms: number) {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(() => vi.advanceTimersByTime(ms));
  } finally {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
  }
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  // A toast clears after `TOAST_MS`; frozen timers keep it up for as long as a test checks it.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('RoomView', () => {
  it("gives each slot the room's receipt", async () => {
    const { screen } = await renderRoom();
    await expect.element(screen.getByRole('heading', { name: 'Trattoria Da Enzo' })).toBeVisible();
    await expect.element(screen.getByText('Summary of Trattoria Da Enzo')).toBeVisible();
    await expect.element(screen.getByText('Cards for 2 people')).toBeVisible();
    await expect.element(screen.getByText('Seed for 2 people, 1 items')).toBeVisible();
  });

  it('gives the app bar and the items nobody while there are no participants', async () => {
    const { screen } = await renderRoom([]);
    await expect.element(screen.getByText('You are nobody')).toBeVisible();
    await expect.element(screen.getByText('Items for nobody, not editing')).toBeVisible();
  });

  it('gives the app bar and the items who you are', async () => {
    const { screen } = await renderRoom();
    await expect.element(screen.getByText('You are p-alex')).toBeVisible();
    await expect.element(screen.getByText('Items for p-alex, not editing')).toBeVisible();
  });

  it('sticks the app bar to the top of the page, above the content', async () => {
    const { screen } = await renderRoom();
    await expect
      .element(screen.getByRole('banner'))
      .toHaveStyle({ position: 'sticky', top: '0px', zIndex: '20' });
  });

  it('opens the identity picker from the app bar, and gives the app bar and the items who you pick', async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Who am I');
    await expect.element(dialog('Identity').getByText('Picking among 2 people')).toBeVisible();
    await button('Pick Sam');
    await expect.element(dialog('Identity')).not.toBeInTheDocument();
    await expect.element(screen.getByText('You are p-sam')).toBeVisible();
    await expect.element(screen.getByText('Items for p-sam, not editing')).toBeVisible();
  });

  it("saves the identity picker's joins and removals to the room, and closes it", async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Who am I');
    await button('Join as Jamie');
    await expect.element(screen.getByText('Cards for 3 people')).toBeVisible();
    await button('Who am I');
    await button('Remove Sam');
    await expect.element(screen.getByText('Cards for 2 people')).toBeVisible();
    await button('Close identity');
    await expect.element(dialog('Identity')).not.toBeInTheDocument();
  });

  it('opens the identity picker afresh, without the name typed before it closed', async () => {
    const { button, dialog } = await renderRoom();
    await button('Who am I');
    await userEvent.fill(dialog('Identity').getByRole('textbox', { name: 'Name' }), 'Jamie');
    await button('Close identity');
    await button('Who am I');
    await expect.element(dialog('Identity').getByRole('textbox', { name: 'Name' })).toHaveValue('');
  });

  it("opens the restaurant's details from the app bar, and closes them", async () => {
    const { button, dialog } = await renderRoom();
    await button('Details');
    await expect.element(dialog('Details').getByText('Details of Trattoria Da Enzo')).toBeVisible();
    await button('Close details');
    await expect.element(dialog('Details')).not.toBeInTheDocument();
  });

  it("opens the share dialog from the app bar with the room's link, copies it, and closes", async () => {
    const { button, dialog, clipboard } = await renderRoom();
    const link = `${window.location.origin}/r/split-r1`;
    await button('Share');
    await expect.element(dialog('Share').getByText(`Link ${link}`)).toBeVisible();
    await button('Copy link');
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(link);
    await button('Close share');
    await expect.element(dialog('Share')).not.toBeInTheDocument();
  });

  it("copies the receipt's summary, not its link, from the summary", async () => {
    const { button, clipboard } = await renderRoom();
    await button('Copy summary');
    expect(clipboard.writeText).toHaveBeenCalledOnce();
    expect(clipboard.writeText.mock.calls[0]?.[0]).toContain('Trattoria Da Enzo');
    expect(clipboard.writeText.mock.calls[0]?.[0]).not.toContain('/r/split-r1');
  });

  it('shows the editor, and gives the items editing, while editing from the app bar', async () => {
    const { screen, button } = await renderRoom();
    const editor = screen.getByRole('region', { name: 'Edit receipt' });
    await expect.element(editor).not.toBeInTheDocument();
    await button('Edit');
    await expect.element(screen.getByText('Editing', { exact: true })).toBeVisible();
    await expect.element(editor).toBeVisible();
    await expect.element(screen.getByText('Items for p-alex, editing')).toBeVisible();
    await button('Edit');
    await expect.element(screen.getByText('Not editing')).toBeVisible();
    await expect.element(editor).not.toBeInTheDocument();
  });

  // Only `setTimeout` and `clearTimeout` are fake here, so the hook's `Date.now()` is real: a pause
  // leaves a few real milliseconds less than `TOAST_MS`, which advancing by `TOAST_MS` covers.
  it('holds the toast up while its toast pauses it, and lets it clear once resumed', async () => {
    const { screen, button } = await renderRoom();
    await button('Copy summary');
    await expect.element(screen.getByRole('status')).toHaveTextContent('Summary copied.');
    await button('Pause toast');
    await advanceTimers(TOAST_MS * 2);
    await expect.element(screen.getByRole('status')).toHaveTextContent('Summary copied.');
    await button('Resume toast');
    await advanceTimers(TOAST_MS);
    await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
  });

  it("shows the editor's notices as the room's toast", async () => {
    const { screen, button } = await renderRoom();
    await button('Edit');
    await button('Notify');
    await expect.element(screen.getByRole('status')).toHaveTextContent('Rate unavailable');
  });

  it("opens the seed dialog from the seed card, imports into the room, and gives the toast the hook's message", async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Seed / presets');
    await button('Import Plitvice');
    await expect.element(dialog('Seed')).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole('heading', { name: 'Konoba Lička Kuća — Plitvice' }))
      .toBeVisible();
    await expect.element(screen.getByRole('status')).toBeVisible();
  });

  it('loads a preset from the seed dialog into the room', async () => {
    const { screen, button } = await renderRoom();
    await button('Seed / presets');
    await button('Load Plitvice');
    await expect
      .element(screen.getByRole('heading', { name: 'Konoba Lička Kuća — Plitvice' }))
      .toBeVisible();
  });

  it('goes to a new room from the seed dialog, and closes it', async () => {
    const { button, dialog, navigate } = await renderRoom();
    await button('Seed / presets');
    await button('Blank room');
    expect(navigate).toHaveBeenCalledOnce();
    expect(parseRoomPath(navigate.mock.calls[0]?.[0] ?? '')).not.toBeNull();
    await button('Close seed');
    await expect.element(dialog('Seed')).not.toBeInTheDocument();
  });

  it('opens the seed dialog afresh, without the text pasted before it closed', async () => {
    const { button, dialog } = await renderRoom();
    await button('Seed / presets');
    await userEvent.fill(dialog('Seed').getByRole('textbox', { name: 'Seed text' }), 'not a seed');
    await button('Close seed');
    await button('Seed / presets');
    await expect
      .element(dialog('Seed').getByRole('textbox', { name: 'Seed text' }))
      .toHaveValue('');
  });

  it('leaves its toast to an open dialog, which shows it', async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Copy summary');
    await expect.element(screen.getByRole('status')).toBeVisible();
    await button('Share');
    await expect.element(dialog('Share').getByRole('status')).toBeVisible();
    expect(screen.getByRole('status').all()).toHaveLength(1);
    await button('Close share');
    await expect.element(screen.getByRole('status')).toBeVisible();
  });
});
