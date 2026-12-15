import { describe, expect, it } from 'vitest';

import { readCapped } from './readCapped';

function post(body: BodyInit | null, headers: Readonly<Record<string, string>> = {}) {
  return new Request('https://x.test/', {
    method: 'POST',
    body,
    headers,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  });
}

/** A stream of `chunks`, with no declared length, as a chunked upload sends it. */
function streamed(chunks: readonly string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

/**
 * A stream of `chunks` that hands over one chunk each time it's read and none ahead, and records
 * the bytes read from it and whether its reader cancelled it.
 */
function counted(chunks: readonly string[]) {
  const encoder = new TextEncoder();
  const record = { pulledBytes: 0, cancelled: false };
  const queue = chunks.map((chunk) => encoder.encode(chunk));
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = queue.shift();
        if (chunk === undefined) {
          controller.close();
          return;
        }
        record.pulledBytes += chunk.byteLength;
        controller.enqueue(chunk);
      },
      cancel() {
        record.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, record };
}

describe('readCapped', () => {
  it('reads a body up to the cap as text', async () => {
    expect(await readCapped(post('héllo'), 6)).toBe('héllo');
  });

  it('drops a byte order mark at the start of the body, as TextDecoder does by default', async () => {
    expect(await readCapped(post('\uFEFF{}'), 6)).toBe('{}');
  });

  it('reads no body as empty', async () => {
    expect(await readCapped(post(null), 6)).toBe('');
  });

  it('reads a body whose declared length is exactly the cap', async () => {
    expect(await readCapped(post(streamed(['abc', 'def']), { 'content-length': '6' }), 6)).toBe(
      'abcdef',
    );
  });

  it('refuses a body whose declared length is over the cap, before reading it', async () => {
    expect(await readCapped(post('short', { 'content-length': '7' }), 6)).toBeNull();
  });

  it('refuses a body with no declared length once more than the cap has arrived', async () => {
    expect(await readCapped(post(streamed(['abcd', 'efg'])), 6)).toBeNull();
  });

  it('reads a streamed body of exactly the cap', async () => {
    expect(await readCapped(post(streamed(['abc', 'def'])), 6)).toBe('abcdef');
  });

  it('stops reading a body once more than the cap has arrived', async () => {
    const { stream, record } = counted(['abcd', 'efg', 'hij', 'klm']);

    expect(await readCapped(post(stream), 6)).toBeNull();
    expect(record.cancelled).toBe(true);
    expect(record.pulledBytes).toBe(7);
  });

  it('reads nothing of a body whose declared length is over the cap', async () => {
    const { stream, record } = counted(['abcd', 'efg']);

    expect(await readCapped(post(stream, { 'content-length': '7' }), 6)).toBeNull();
    expect(record.pulledBytes).toBe(0);
  });
});
