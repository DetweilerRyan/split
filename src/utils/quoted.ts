// How an error's message or a log line shows a value someone outside the app chose: a caller of a
// function, a request, or another service's answer. Nothing limits how long such a value is, so a
// message never holds one whole.

/** The most characters of a value that a message quotes. */
export const MOST_QUOTED = 80;

/**
 * `value` in quotes, as docs/engineering/error-handling.md asks of a value an error names. One
 * longer than `MOST_QUOTED` is cut there, with its whole length after it.
 */
export function quoted(value: string): string {
  if (value.length <= MOST_QUOTED) return `"${value}"`;
  return `"${value.slice(0, MOST_QUOTED)}…" (${String(value.length)} characters)`;
}
