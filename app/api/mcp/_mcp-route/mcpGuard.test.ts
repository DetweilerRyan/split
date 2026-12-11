import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { isRateLimited, normalizeIp } from '../../_request-limits/rateLimit';
import { readCapped } from '../../_request-limits/readCapped';
import { guardMcp, MAX_BODY_BYTES } from './mcpGuard';

const jsonRpcError = z.object({ error: z.object({ message: z.string() }) });

describe('guardMcp', () => {
  async function ok(req: Request) {
    return new Response(await req.text());
  }
  function post(body: string, ip = '9.9.9.9') {
    return new Request('https://x.test/api/mcp', {
      method: 'POST',
      body,
      headers: { 'x-real-ip': ip },
    });
  }
  /** The real limits, on a monotonic clock that reads `time`. */
  function depsAt(time: number) {
    return { clock: { now: () => time }, readCapped, normalizeIp, isRateLimited };
  }

  it('rejects oversized bodies with a JSON-RPC 413', async () => {
    const res = await guardMcp(ok, depsAt(0))(post('x'.repeat(MAX_BODY_BYTES + 1)));
    expect(res.status).toBe(413);
    expect(jsonRpcError.parse(await res.json()).error.message).toMatch(/too large/);
  });

  it('forwards the body unchanged', async () => {
    const res = await guardMcp(ok, depsAt(0))(post('{"method":"tools/list"}'));
    expect(await res.text()).toBe('{"method":"tools/list"}');
  });

  it("refuses an IP's 31st tool call in a minute on the clock it is given, then lets it through", async () => {
    const call = '{"method":"tools/call"}';
    for (let i = 0; i < 30; i++) await guardMcp(ok, depsAt(1000))(post(call, '9.9.9.8'));

    const limited = await guardMcp(ok, depsAt(60_999))(post(call, '9.9.9.8'));
    expect(limited.status).toBe(429);
    expect(jsonRpcError.parse(await limited.json()).error.message).toBe('Rate limit exceeded');
    expect((await guardMcp(ok, depsAt(61_000))(post(call, '9.9.9.8'))).status).toBe(200);
  });

  it("doesn't count a message that calls no tool, such as a listing, towards an IP's limit", async () => {
    const list = '{"method":"tools/list"}';
    for (let i = 0; i < 30; i++) await guardMcp(ok, depsAt(1000))(post(list, '9.9.9.7'));

    expect((await guardMcp(ok, depsAt(1000))(post(list, '9.9.9.7'))).status).toBe(200);
    expect(
      (await guardMcp(ok, depsAt(1000))(post('{"method":"tools/call"}', '9.9.9.7'))).status,
    ).toBe(200);
  });
});
