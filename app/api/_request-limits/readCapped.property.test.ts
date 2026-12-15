import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { readCapped } from './readCapped';

/**
 * A body, sometimes starting with a byte order mark, cut into chunks at any bytes, even inside a
 * character. `text` is what reading it gives: the body without its byte order mark, which
 * `TextDecoder` drops by default.
 */
const body = fc
  .tuple(
    fc.boolean(),
    fc.string({ unit: 'grapheme', maxLength: 40 }),
    fc.array(fc.nat(), { maxLength: 6 }),
  )
  .map(([bom, text, cuts]) => {
    const bytes = new TextEncoder().encode(bom ? `\uFEFF${text}` : text);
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

/**
 * A stream of `chunks` that hands over one chunk each time it's read and none ahead, and records
 * the bytes read from it and whether its reader cancelled it.
 */
function counted(chunks: readonly (readonly number[])[]) {
  const record = { pulledBytes: 0, cancelled: false };
  const queue = [...chunks];
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = queue.shift();
        if (chunk === undefined) {
          controller.close();
          return;
        }
        record.pulledBytes += chunk.length;
        controller.enqueue(new Uint8Array(chunk));
      },
      cancel() {
        record.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, record };
}

function post(stream: ReadableStream<Uint8Array>, declared: number | undefined) {
  return new Request('https://x.test/', {
    method: 'POST',
    body: stream,
    headers: declared === undefined ? {} : { 'content-length': String(declared) },
    ...halfDuplex,
  });
}

describe('readCapped', () => {
  it('reads a body no longer than the cap, without a byte order mark, and refuses a longer one or a longer declared length', async () => {
    await fc.assert(
      fc.asyncProperty(sent, async ({ body: { text, size, chunks }, maxBytes, declared }) => {
        const fits = size <= maxBytes && (declared === undefined || declared <= maxBytes);

        expect(await readCapped(post(counted(chunks).stream, declared), maxBytes)).toBe(
          fits ? text : null,
        );
      }),
    );
  });

  it('stops reading a body once it passes the cap, and reads none whose declared length is over it', async () => {
    await fc.assert(
      fc.asyncProperty(sent, async ({ body: { size, chunks }, maxBytes, declared }) => {
        const { stream, record } = counted(chunks);
        const largestChunk = Math.max(0, ...chunks.map((chunk) => chunk.length));

        await readCapped(post(stream, declared), maxBytes);

        if (declared !== undefined && declared > maxBytes) {
          expect(record.pulledBytes).toBe(0);
        } else if (size > maxBytes) {
          expect(record.cancelled).toBe(true);
          expect(record.pulledBytes).toBeLessThanOrEqual(maxBytes + largestChunk);
        } else {
          expect(record.pulledBytes).toBe(size);
        }
      }),
    );
  });
});
