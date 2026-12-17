/* oxlint-disable -- a throwaway page for one trial, never merged */
'use client';

import { useEffect, useState } from 'react';

import { zeroAmount } from '@/domain/money/amount';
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
  function keep(socket: WebSocket) {
    opened.latest = socket;
  }
  return {
    SocketClass: class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        keep(this);
      }
    },
    drop() {
      const { latest } = opened;
      if (latest === null) return;
      opened.latest = null;
      latest.onclose?.(new CloseEvent('close', { code: 4000 }));
      latest.onopen = latest.onmessage = latest.onerror = latest.onclose = null;
      latest.close();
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
      const online = () => {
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
          socket: droppableSocket(),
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
        onSilence: () => {
          say('no answer: reconnecting');
          server.drop();
        },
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
        const is = server.isConnected();
        if (is !== was) say(is ? 'connected' : 'DISCONNECTED');
        was = is;
        setConnected(is);
      }, 250);
      const seen = () => {
        say(document.hidden ? 'screen hidden' : 'screen shown');
        if (document.hidden) return;
        server.hurry();
        keeper.now();
      };
      document.addEventListener('visibilitychange', seen);
      end = () => {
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
  const join = () => {
    const person = ids.person();
    if (!store.edit({ kind: 'addPerson', person, name })) return;
    localStorage.setItem(`trial-me-${roomIdFromUuid(location.hash.slice(1))}`, person);
    setMe(person);
    keeper.as(person);
  };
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
      <section>
        <h2 className="font-bold">Here now ({here.length})</h2>
        <ul data-testid="here">
          {here.map((each) => (
            <li key={each.phone}>
              {people.find(({ id }) => id === each.person)?.name ?? 'Someone'}
              {each.phone === phone ? ' (this phone)' : ''}
            </li>
          ))}
        </ul>
      </section>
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
      <section className="flex flex-col gap-2">
        <h2 className="font-bold">Items (tap to claim)</h2>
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
                {item.name}:{' '}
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
