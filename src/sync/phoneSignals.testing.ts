import type { PhonePage } from './phoneSignals';

/** A page whose events a test sends by hand. Its phone is on Wi-Fi. */
export function fakePage() {
  const listeners = new Map<string, readonly EventListenerOrEventListenerObject[]>();
  const followed = {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      const left = listeners.get(type) ?? [];
      listeners.set(
        type,
        left.filter((each) => each !== listener),
      );
    },
  };
  const document = { ...followed, hidden: false };
  const connection = {
    type: 'wifi',
    addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
      if (listener !== null) followed.addEventListener(type, listener);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
      if (listener !== null) followed.removeEventListener(type, listener);
    },
  };
  const page: PhonePage = {
    window: followed,
    document,
    navigator: { onLine: true, connection },
  };

  /** Sends the page an event as the browser would, or as a script would when not `trusted`. */
  function send(type: string, { trusted = true, persisted = false } = {}): void {
    // A browser lets nobody set `isTrusted`, so it's set on an object that stands in for the event.
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- `Object.create` is typed `any`, and this gives what its first argument is.
    const event: Event = Object.create(new Event(type), {
      isTrusted: { value: trusted },
      persisted: { value: persisted },
    });
    listeners.get(type)?.forEach((listener) => {
      if (typeof listener === 'function') listener(event);
      else listener.handleEvent(event);
    });
  }
  /** How many listeners are left. */
  function listening(): number {
    return [...listeners.values()].flat().length;
  }
  return { page, document, connection, send, listening };
}
