// What a document can hold besides what JSON can: a date, a time or a URL, as the object it is. A
// copy in use holds the object. Where a copy leaves, for storage or another copy, `encoded` writes
// each as a tagged object JSON can hold, and reading one back makes the object again.
//
// Every copy, on any version of the app, must read a tag the same way, so a kind here never
// changes what it means. A copy that doesn't know a tag keeps the tagged object as it came, and
// passes it on. sharedDocument.readme.md says how to add a kind.

/** One kind of value: its tag, the text one writes as, and how to make one from its text. */
type Kind = {
  readonly type: string;
  /** The text `value` writes as, or null when it isn't one of this kind. */
  readonly textOf: (value: object) => string | null;
  readonly read: (text: string) => object;
};

// Each writes as text that reads back as the same value.
const KINDS: readonly Kind[] = [
  {
    type: 'Temporal.PlainDate',
    textOf: (value) => (value instanceof Temporal.PlainDate ? value.toString() : null),
    read: (text) => Temporal.PlainDate.from(text),
  },
  {
    type: 'Temporal.PlainDateTime',
    textOf: (value) => (value instanceof Temporal.PlainDateTime ? value.toString() : null),
    read: (text) => Temporal.PlainDateTime.from(text),
  },
  {
    type: 'Temporal.PlainTime',
    textOf: (value) => (value instanceof Temporal.PlainTime ? value.toString() : null),
    read: (text) => Temporal.PlainTime.from(text),
  },
  {
    type: 'Temporal.PlainYearMonth',
    textOf: (value) => (value instanceof Temporal.PlainYearMonth ? value.toString() : null),
    read: (text) => Temporal.PlainYearMonth.from(text),
  },
  {
    type: 'Temporal.PlainMonthDay',
    textOf: (value) => (value instanceof Temporal.PlainMonthDay ? value.toString() : null),
    read: (text) => Temporal.PlainMonthDay.from(text),
  },
  {
    type: 'Temporal.Instant',
    textOf: (value) => (value instanceof Temporal.Instant ? value.toString() : null),
    read: (text) => Temporal.Instant.from(text),
  },
  {
    type: 'Temporal.ZonedDateTime',
    textOf: (value) => (value instanceof Temporal.ZonedDateTime ? value.toString() : null),
    read: (text) => Temporal.ZonedDateTime.from(text),
  },
  {
    type: 'Temporal.Duration',
    textOf: (value) => (value instanceof Temporal.Duration ? value.toString() : null),
    read: (text) => Temporal.Duration.from(text),
  },
  {
    type: 'URL',
    textOf: (value) => (value instanceof URL ? value.href : null),
    read: (text) => new URL(text),
  },
];

/** The tag of `value` and the text it writes as, when it's a date, a time or a URL. */
function tagged(value: object): { readonly $type: string; readonly $value: string } | null {
  for (const { type, textOf } of KINDS) {
    const text = textOf(value);
    if (text !== null) return { $type: type, $value: text };
  }
  return null;
}

/** Whether `value` is a list, or an object of no class, which JSON keeps as it is. */
export function isPlain(value: object): boolean {
  const kind: unknown = Object.getPrototypeOf(value);
  return kind === Object.prototype || kind === Array.prototype || kind === null;
}

/**
 * The tag and text of `value` when it's a date, a time or a URL, as one line, and null for
 * anything else. Two such values are the same one exactly when these match.
 */
export function heldText(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const held = tagged(value);
  return held === null ? null : `${held.$type} ${held.$value}`;
}

/** `value` with each part that changed under `each`, and `value` itself when none did. */
function withParts(value: object, each: (part: unknown) => unknown): unknown {
  if (Array.isArray(value)) {
    const list: readonly unknown[] = value;
    const parts = list.map(each);
    return parts.every((part, index) => Object.is(part, list[index])) ? value : parts;
  }
  const entries = Object.entries(value);
  const parts = entries.map(([key, part]) => [key, each(part)] as const);
  const isSame = parts.every(([, part], index) => Object.is(part, entries[index]?.[1]));
  return isSame ? value : Object.fromEntries(parts);
}

/**
 * `value` for a caller to hold: with each URL in it, at any depth, as another that says the same.
 * Nothing can freeze a URL, so a caller given the copy's own could change the copy, and a change
 * it had already sent. A date can't be changed, and is given as it is. It's `value` itself when it
 * holds no URL.
 */
export function lent(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  if (value instanceof URL) return new URL(value.href);
  return isPlain(value) ? withParts(value, lent) : value;
}

/**
 * `value` as JSON can hold it: each date, time or URL in it, at any depth, as an object of its
 * `$type` and its text as `$value`. Store or send this, never the value itself: JSON would write a
 * date as bare text, which reads back as text. It's `value` itself when it holds none.
 */
export function encoded(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  return tagged(value) ?? (isPlain(value) ? withParts(value, encoded) : value);
}

/**
 * A calendar named in a date's text. Only a date in the ISO calendar is held, and its text names
 * none: a phone on the polyfill knows few others, and every phone must read a date alike. Told
 * from the text, so no phone asks its own `Temporal` which calendars there are.
 */
const NAMES_CALENDAR = /\[!?u-ca=/;

/**
 * The value `type` makes of `text`, or undefined unless it writes back as exactly `text`, in the
 * ISO calendar.
 */
function made(type: unknown, text: unknown): object | undefined {
  const kind = KINDS.find((each) => each.type === type);
  if (kind === undefined || typeof text !== 'string') return undefined;
  if (NAMES_CALENDAR.test(text)) return undefined;
  try {
    const value = kind.read(text);
    return kind.textOf(value) === text ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What `encoded` was given, from what it gave. An object with a tag this app doesn't know, or
 * whose text isn't just as its kind writes it, stays the plain object it is, so it's stored and
 * sent on unchanged. Going through it again changes nothing.
 */
export function decoded(json: unknown): unknown {
  if (typeof json !== 'object' || json === null || !isPlain(json)) return json;
  if (!Array.isArray(json) && Object.keys(json).length === 2) {
    const value = made(Reflect.get(json, '$type'), Reflect.get(json, '$value'));
    if (value !== undefined) return value;
  }
  return withParts(json, decoded);
}
