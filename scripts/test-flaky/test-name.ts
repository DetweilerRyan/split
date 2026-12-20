// Which tests a name given to test-flaky.ts's --test fits.

/**
 * The pattern, for Vitest's --testNamePattern, that fits each test whose full name is `name` or ends
 * with it, as whole titles. A full name is the titles of the `describe`s around the test, then its
 * own, with ` > ` between them.
 */
export function namePattern(name: string): string {
  return `(^| > )${RegExp.escape(name)}$`;
}
