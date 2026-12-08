import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readCapped } from './readCapped';

/** A body's text, cut into chunks at any bytes, even inside a character. */
const body = fc
  .tuple(fc.string({ unit: 'grapheme', maxLength: 40 }), fc.array(fc.nat(), { maxLength: 6 }))
  .map(([text, cuts]) => {
    const bytes = new TextEncoder().encode(text);
    const at = [...new Set(cuts.map((cut) => cut % (bytes.length + 1)))].toSorted((a, b) => a - b);
    const chunks = [0, ...at].map((start, i) =>
      Array.from(bytes.subarray(start, at[i] ?? bytes.length)),
    );
    return { text, size: bytes.length, chunks };
  });

/** A byte count near `size`, either side of it, or any up to 200. */
function near(size: number) {
  return fc.oneof(fc.integer({ min: Math.max(0, size - 2), max: size + 2 }), fc.nat({ max: 200 }));
}

/**
 * A body, the cap, and the length the request declares: none, the truth, or a count near the cap,
 * which may be too little or too much.
 */
const sent = body.chain((sentBody) =>
  near(sentBody.size).chain((maxBytes) =>
    fc.record({
      body: fc.constant(sentBody),
      maxBytes: fc.constant(maxBytes),
      declared: fc.oneof(fc.constant(undefined), fc.constant(sentBody.size), near(maxBytes)),
    }),
  ),
);

// Node sends a stream body only half duplex, which TypeScript's RequestInit doesn't name.
const halfDuplex = { duplex: 'half' };

function streamed(chunks: readonly (readonly number[])[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    },
  });
}

describe('readCapped', () => {
  it('reads a body no longer than the cap, and refuses a longer one or a longer declared length', async () => {
    await fc.assert(
      fc.asyncProperty(sent, async ({ body: { text, size, chunks }, maxBytes, declared }) => {
        const request = new Request('https://x.test/', {
          method: 'POST',
          body: streamed(chunks),
          headers: declared === undefined ? {} : { 'content-length': String(declared) },
          ...halfDuplex,
        });
        const fits = size <= maxBytes && (declared === undefined || declared <= maxBytes);

        expect(await readCapped(request, maxBytes)).toBe(fits ? text : null);
      }),
    );
  });
});
