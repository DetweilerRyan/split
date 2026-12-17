/* oxlint-disable -- a throwaway page for one trial, never merged */
'use client';

import { useEffect, useState } from 'react';

import { zeroAmount } from '@/domain/money/amount';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { createRoomId, roomIdFromUuid, roomUuid } from '@/domain/room/roomId';
import { sharedRoomIds } from '@/domain/room/sharedRoomIds';
import {
  type ConvexRoom,
  type DroppableSocket,
  type Here,
  connectToConvex,
} from '@/sync/convexRoomServer';
import { hereKeeper } from '@/sync/hereKeeper';
import { sessionUserId } from '@/sync/liveblocksAuth';
import { createRoomCopyStorage } from '@/sync/roomCopyStorage';
import { type RoomCopyState, type RoomCopyStore, openRoomCopy } from '@/sync/roomCopyStore';
import { ROOM_PASS_PATH } from '@/sync/roomPassKeeper';
import { requestRoomToken } from '@/sync/roomToken';
import { createScheduler } from '@/utils/scheduler';

const ids = sharedRoomIds((count) => crypto.getRandomValues(new Uint8Array(count)));
const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? '';
const SAMPLE = {
  title: 'Trattoria da Enzo',
  address: 'Via dei Vascellari 29, Roma',
  purchasedAt: '2026-12-12T20:15',
  mealType: 'Dinner',
  currency: 'EUR',
  displayCurrency: 'USD',
  rate: 1.1,
  rateDate: '2026-12-12',
  total: 96,
  cardTipEur: 0,
  cashTipEur: 0,
  bankUsd: 0,
  roster: [],
  items: [
    ['Carciofo alla giudia', 'Fried artichoke', 8],
    ['Supplì (1/2)', 'Rice ball', 3],
    ['Supplì (2/2)', 'Rice ball', 3],
    ['Cacio e pepe', 'Cheese and pepper pasta', 13],
    ['Carbonara', 'Carbonara', 14],
    ['Amatriciana', 'Tomato and pork pasta', 13],
    ['Polpette al sugo', 'Meatballs in sauce', 15],
    ['Vino della casa', 'House wine', 12],
    ['Tiramisù (1/2)', 'Tiramisu', 6],
    ['Tiramisù (2/2)', 'Tiramisu', 6],
    ['Acqua', 'Water', 3],
  ].map(([name, en, eur], index) => ({ id: `item-${index}`, name, en, eur })),
};
const DISHES = ['Fries', 'Pizza', 'Salad', 'Wine', 'Soup', 'Bread', 'Cake', 'Coffee'];

type Open = {
  store: RoomCopyStore;
  server: ConvexRoom;
  keeper: ReturnType<typeof hereKeeper<string | null>>;
  phone: string;
};

/**
 * A `WebSocket` class for Convex's client, and a way to drop the connection it last opened. A phone
 * that moves between networks can hold a connection that's dead without knowing. The client waits
 * 60 s before it doubts one, and a dead one doesn't say it has closed, so `drop` says so for it.
 */
function droppableSocket(): DroppableSocket {
  const opened: { latest: WebSocket | null } = { latest: null };
  let dialled: () => void = () => {};
  function keep(socket: WebSocket) {
    opened.latest = socket;
    // Once the client has the socket this is making, and before it can open.
    queueMicrotask(() => dialled());
  }
  return {
    SocketClass: class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        keep(this);
      }
    },
    onDial(listener) {
      dialled = listener;
    },
    drop() {
      const { latest } = opened;
      // One that's closed is already being replaced, and telling the client again restarts its wait.
      if (latest !== null && latest.readyState <= WebSocket.OPEN) {
        opened.latest = null;
        latest.onclose?.(new CloseEvent('close', { code: 4000 }));
        latest.onopen = latest.onmessage = latest.onerror = latest.onclose = null;
        latest.close();
      }
      // Convex's client waits up to 24 s before it tries again, unless it hears this.
      window.dispatchEvent(new Event('online'));
    },
  };
}

export function Trial() {
  const [log, setLog] = useState<readonly string[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [state, setState] = useState<RoomCopyState | null>(null);
  const [here, setHere] = useState<readonly Here[]>([]);
  const [connected, setConnected] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState('');
  const [refused, setRefused] = useState('');

  useEffect(() => {
    const say = (text: string) =>
      setLog((lines) =>
        [`${new Date().toTimeString().slice(0, 8)} ${text}`, ...lines].slice(0, 300),
      );
    let gone = false;
    let end = () => {};
    let roomId = roomIdFromUuid(location.hash.slice(1));
    if (roomId === null) {
      roomId = createRoomId(() => crypto.randomUUID());
      history.replaceState(null, '', `#${roomUuid(roomId)}`);
    }
    const room = roomId;
    const onError = (what: string) => (error: unknown) =>
      say(`ERROR ${what}: ${String(error).slice(0, 200)}`);
    void (async () => {
      const scheduler = createScheduler(window);
      // The network may be a new one, on which the old connection is dead. This listens before
      // Convex's client does, so the client finds no connection and opens one at once.
      const parts: { server?: ConvexRoom; keeper?: { now: () => void } } = {};
      const online = (event: Event) => {
        // `drop` sends one of its own, for Convex's client.
        if (!event.isTrusted) return;
        say('back online');
        parts.server?.hurry();
        parts.server?.drop();
        parts.keeper?.now();
      };
      window.addEventListener('online', online);
      const server = connectToConvex(
        { url, roomId: room },
        {
          askForPass: async () => {
            const answer = await requestRoomToken((u, i) => fetch(u, i), ROOM_PASS_PATH, {
              room,
              userId: sessionUserId({
                storage: () => localStorage,
                randomUUID: () => crypto.randomUUID(),
              }),
            });
            say(`pass ${answer.status}`);
            return answer;
          },
          scheduler,
          clock: () => Date.now(),
          socket: droppableSocket(),
          post: (u, i) => fetch(u, i),
          onSilence: () => say('no answer: reconnecting'),
          onError: onError('pass'),
        },
      );
      const phone = ids.phone();
      const store = await openRoomCopy(room, {
        server,
        storage: createRoomCopyStorage(indexedDB, 'trial-rooms'),
        newPhoneId: () => phone,
        onError: onError('sync'),
      });
      const mine = localStorage.getItem(`trial-me-${room}`);
      const keeper = hereKeeper<string | null>(mine, {
        say: (person) => server.sayHere(phone, person),
        scheduler,
        onError: onError('here'),
      });
      parts.server = server;
      parts.keeper = keeper;
      let last = store.state();
      const stopStore = store.subscribe(() => {
        const next = store.state();
        if (JSON.stringify(next.room) !== JSON.stringify(last.room)) say('room changed');
        if (next.synced !== last.synced) say(next.synced ? 'all sent' : 'not sent yet');
        last = next;
        setState(next);
      });
      const stopHere = server.watchHere((list) => {
        say(`here: ${list.length} phone(s)`);
        setHere(list);
      }, onError('here list'));
      let was = false;
      const poll = setInterval(() => {
        const is = navigator.onLine && server.isConnected();
        if (is !== was) say(is ? 'connected' : 'DISCONNECTED');
        was = is;
        setConnected(is);
      }, 250);
      let hiddenAt = Date.now();
      const seen = () => {
        if (document.hidden) hiddenAt = Date.now();
        const away = Math.round((Date.now() - hiddenAt) / 1000);
        say(document.hidden ? 'screen hidden' : `screen shown after ${away} s`);
        if (document.hidden) return;
        server.hurry();
        if (!server.isConnected()) server.drop();
        keeper.now();
      };
      document.addEventListener('visibilitychange', seen);
      const left = () => void server.leave(phone).catch(() => undefined);
      // A page the browser kept whole, shown again with the back button.
      const back = (event: PageTransitionEvent) => {
        if (event.persisted) keeper.now();
      };
      window.addEventListener('pagehide', left);
      window.addEventListener('pageshow', back);
      // Chrome on Android says when the network changes; Safari has no `navigator.connection`.
      const network = (navigator as { connection?: EventTarget & { type?: string } }).connection;
      let type = network?.type;
      let checked = 0;
      const check = (why: string) => {
        if (Date.now() - checked < 2_000) return;
        checked = Date.now();
        say(`checking: ${why}`);
        keeper.now();
      };
      const changed = () => {
        if (network?.type === type) return check('network signal changed');
        say(`network: ${type} to ${network?.type}`);
        type = network?.type;
        server.hurry();
        keeper.now();
      };
      const touched = () => check('touched');
      const offline = () => say('browser says offline');
      network?.addEventListener('change', changed);
      window.addEventListener('pointerdown', touched);
      window.addEventListener('offline', offline);
      end = () => {
        window.removeEventListener('pagehide', left);
        window.removeEventListener('pageshow', back);
        network?.removeEventListener('change', changed);
        window.removeEventListener('pointerdown', touched);
        window.removeEventListener('offline', offline);
        window.removeEventListener('online', online);
        document.removeEventListener('visibilitychange', seen);
        clearInterval(poll);
        stopHere();
        stopStore();
        keeper.stop();
        void store.close().then(() => server.close());
      };
      if (gone) return end();
      setMe(mine);
      setState(store.state());
      setOpen({ store, server, keeper, phone });
      say('opened');
    })().catch(onError('open'));
    return () => {
      gone = true;
      end();
    };
  }, []);

  if (url === '') return <p className="p-4">No NEXT_PUBLIC_CONVEX_URL in this build.</p>;
  if (open === null || state === null) return <p className="p-4">Opening… {log[0]}</p>;
  const { store, keeper, phone } = open;
  const { participants: people, items } = state.room;
  // Each person once, however many phones they have, then each phone nobody has joined on.
  const hereNow = [
    ...people.flatMap(({ id, name }) => {
      const phones = here.filter((each) => each.person === id);
      const mine = phones.some((each) => each.phone === phone);
      return phones.length === 0 ? [] : [{ key: id as string, label: name, mine }];
    }),
    ...here
      .filter((each) => !people.some(({ id }) => id === each.person))
      .map((each) => ({ key: each.phone, label: 'Someone', mine: each.phone === phone })),
  ];
  const join = () => {
    const person = ids.person();
    if (!store.edit({ kind: 'addPerson', person, name })) return;
    localStorage.setItem(`trial-me-${roomIdFromUuid(location.hash.slice(1))}`, person);
    setMe(person);
    keeper.as(person);
  };
  const fill = (receipt: unknown) => {
    const seed = receiptSeedSchema.safeDecode(receipt as never);
    if (!seed.success)
      return setRefused(
        seed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
    const added = store.edit({
      kind: 'seed',
      seed: seed.data,
      people: seed.data.roster.map(() => ids.person()),
    });
    setRefused(added ? '' : 'This room already has a receipt. Tap New room first.');
  };
  const priceOf = (item: (typeof items)[number]) =>
    item.eur.kind === 'valid' ? Number(item.eur.value) : 0;
  const owes = (id: string) =>
    items.reduce((sum, item) => {
      const claimers = people.filter((p) => item.claims[p.id]);
      return claimers.some((p) => p.id === id) ? sum + priceOf(item) / claimers.length : sum;
    }, 0);
  const button = 'rounded bg-indigo-600 px-3 py-2 text-white disabled:opacity-40';
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-4">
      <p>
        <b data-testid="status">{connected ? 'Connected' : 'Offline'}</b> ·{' '}
        <span data-testid="sent">{state.synced ? 'all sent' : 'NOT SENT YET'}</span>
        {state.needsUpdate ? ' · needs update' : ''}
      </p>
      <div className="flex gap-2">
        <button
          className={button}
          onClick={() => {
            if (navigator.share)
              void navigator.share({ url: location.href }).catch(() => undefined);
            else void navigator.clipboard.writeText(location.href);
          }}
        >
          Share this room
        </button>
        <button
          className={button}
          onClick={() => {
            history.replaceState(null, '', location.pathname);
            location.reload();
          }}
        >
          New room
        </button>
      </div>
      {me === null || !people.some(({ id }) => id === me) ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            join();
          }}
        >
          <input
            aria-label="Your name"
            className="flex-1 rounded border p-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button className={button}>Join</button>
        </form>
      ) : null}
      <section>
        <h2 className="font-bold">Here now ({hereNow.length})</h2>
        <ul data-testid="here">
          {hereNow.map(({ key, label, mine }) => (
            <li key={key}>
              {label}
              {mine ? ' (this phone)' : ''}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        {items.length === 0 ? (
          <>
            <button className={button} onClick={() => fill(SAMPLE)}>
              Fill with a sample dinner
            </button>
            <details>
              <summary>Or paste a receipt from a chat bot</summary>
              <textarea
                aria-label="Receipt JSON"
                className="h-32 w-full rounded border p-2 text-xs"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
              />
              <button
                className={button}
                onClick={() => {
                  try {
                    fill(JSON.parse(pasted.replace(/^[^{]*/, '').replace(/[^}]*$/, '')));
                  } catch {
                    setRefused('That is not JSON.');
                  }
                }}
              >
                Use this receipt
              </button>
            </details>
          </>
        ) : null}
        {refused === '' ? null : (
          <p role="alert" className="text-red-700">
            {refused}
          </p>
        )}
        <h2 className="font-bold">{String(state.room.title)}: items (tap to claim)</h2>
        <ul data-testid="owes">
          {people.map((p) => (
            <li key={p.id}>
              {p.name}
              {p.number === null ? '' : ` ${p.number}`}: {owes(p.id).toFixed(2)}
            </li>
          ))}
        </ul>
        <button
          className={button}
          onClick={() => {
            const dish = DISHES[Math.floor(Math.random() * DISHES.length)]!;
            store.edit({
              kind: 'addItem',
              item: ids.item(),
              fields: { name: dish, en: dish, eur: zeroAmount },
            });
          }}
        >
          Add an item
        </button>
        <ul data-testid="items" className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id}>
              <button
                className="w-full rounded border p-2 text-left"
                disabled={me === null}
                onClick={() =>
                  store.edit({
                    kind: 'claim',
                    item: item.id,
                    people: [me as never],
                    claimed: item.claims[me as never] !== true,
                  })
                }
              >
                {item.name} {priceOf(item).toFixed(2)}:{' '}
                {people
                  .filter(({ id }) => item.claims[id])
                  .map((p) => p.name)
                  .join(', ') || 'nobody'}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <button className={button} onClick={() => void navigator.clipboard.writeText(log.join('\n'))}>
        Copy log
      </button>
      <pre data-testid="log" className="text-xs whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}
