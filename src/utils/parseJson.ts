/** The value `text` holds as JSON, or undefined when it isn't JSON, for a reader to check. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
