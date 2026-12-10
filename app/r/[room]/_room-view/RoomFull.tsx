import { MOST_PHONES_IN_A_ROOM } from '@/sync/whoIsHere';

/**
 * What a phone shows once a full room has turned it away: that the room is full, how many phones
 * it holds, and to open the link again when someone leaves. It offers no other way in, as the owner
 * decided on #338.
 */
export function RoomFull() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <section className="card p-5" aria-labelledby="room-full-title">
        <h1 id="room-full-title" className="text-xl font-extrabold">
          This room is full
        </h1>
        <p className="mt-2 text-slate-600">
          Up to {MOST_PHONES_IN_A_ROOM} phones can be in a room at once. Open the room link again
          when someone leaves.
        </p>
      </section>
    </main>
  );
}
