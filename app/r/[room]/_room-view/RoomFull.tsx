import { mergeClasses } from '@/utils/mergeClasses';

/** What the room's plan sets, which its composition root passes in. */
export type RoomFullConfig = {
  /** How many phones can be in one room at once. */
  readonly mostPhones: number;
};

type RoomFullProps = {
  readonly config: RoomFullConfig;
  /** Where the caller places it, such as its width; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * What a phone shows once a full room has turned it away: that the room is full, how many phones
 * it holds, and to open the link again when someone leaves. It offers no other way in, as the owner
 * decided on #338.
 */
export function RoomFull({ config, className }: RoomFullProps) {
  return (
    <main className={mergeClasses('px-4 py-8', className)}>
      <section className="card p-5" aria-labelledby="room-full-title">
        <h1 id="room-full-title" className="text-xl font-extrabold">
          This room is full
        </h1>
        <p className="mt-2 text-slate-600">
          Up to {config.mostPhones} phones can be in a room at once. Open the room link again when
          someone leaves.
        </p>
      </section>
    </main>
  );
}
