import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { requestErrorLine } from './requestErrorLine';

const route = {
  path: '/items/7',
  routePath: '/items/[id]',
  routeType: 'route',
  method: 'POST',
} as const;

/**
 * What a chain's last error points to: nothing, `undefined`, `null`, a value that isn't an `Error`,
 * or an earlier error.
 */
const ending = fc.oneof(
  fc.constant({ kind: 'none' } as const),
  fc.constant({ kind: 'undefined' } as const),
  fc.constant({ kind: 'null' } as const),
  fc.oneof(fc.string(), fc.integer()).map((value) => ({ kind: 'value', value }) as const),
  fc.nat().map((back) => ({ kind: 'cycle', back }) as const),
);

/**
 * A chain of errors, each the cause of the one before, with the messages it was built from and
 * how it ends. A cycle points the last error back at one of the chain's errors, itself included.
 */
const chains = fc
  .record({
    messages: fc.uniqueArray(fc.string(), { minLength: 1, maxLength: 8 }),
    typeErrors: fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }),
    ending,
  })
  .map(({ messages, typeErrors, ending }) => {
    const errors = messages.map((message, i) =>
      typeErrors[i] === true ? new TypeError(message) : new Error(message),
    );
    errors.forEach((error, i) => {
      const next = errors[i + 1];
      if (next !== undefined) error.cause = next;
    });
    const last = errors.at(-1);
    if (last !== undefined) {
      if (ending.kind === 'undefined') last.cause = undefined;
      if (ending.kind === 'null') last.cause = null;
      if (ending.kind === 'value') last.cause = ending.value;
      if (ending.kind === 'cycle') last.cause = errors[ending.back % errors.length];
    }
    return { errors, ending };
  });

describe('requestErrorLine', () => {
  it('logs every error the chain holds once, in order, and a value that ends it', () => {
    fc.assert(
      fc.property(chains, ({ errors, ending }) => {
        const [first] = errors;
        const { causes } = JSON.parse(requestErrorLine(first, route)) as {
          readonly causes: readonly { readonly name: string; readonly message: string }[];
        };

        const expected = errors.slice(1).map((error) => ({
          name: error.name,
          message: error.message,
        }));
        if (ending.kind === 'null') expected.push({ name: 'null', message: 'null' });
        if (ending.kind === 'value') {
          expected.push({ name: typeof ending.value, message: String(ending.value) });
        }
        expect(causes.map(({ name, message }) => ({ name, message }))).toStrictEqual(expected);
      }),
    );
  });
});
