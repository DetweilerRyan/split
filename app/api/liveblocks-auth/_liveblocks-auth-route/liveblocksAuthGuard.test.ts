import { describe, expect, it } from 'vitest';
import { isRateLimited, normalizeIp } from '../../_request-limits/rateLimit';
import { readCapped } from '../../_request-limits/readCapped';
import { guardLiveblocksAuth, MAX_TOKEN_REQUEST_BYTES } from './liveblocksAuthGuard';

/** The real limits, on a monotonic clock that reads `time`. */
function depsAt(time: number) {
  return { clock: { now: () => time }, readCapped, normalizeIp, isRateLimited };
}

/** The guard's refusal, or an answer holding the body it accepted, at `time` on the clock. */
async function echo(request: Request, time = 0): Promise<Response> {
  const guarded = await guardLiveblocksAuth(request, depsAt(time));
  return guarded.status === 'refused' ? guarded.response : new Response(guarded.body);
}

function post(body: string, ip: string) {
  return new Request('https://x.test/api/liveblocks-auth', {
    method: 'POST',
    body,
    headers: { 'x-real-ip': ip },
  });
}

describe('guardLiveblocksAuth', () => {
  it('passes the body on unchanged', async () => {
    const response = await echo(post('{"room":"r"}', '10.0.0.1'));

    expect(await response.text()).toBe('{"room":"r"}');
  });

  it('refuses a body over the cap with a 413', async () => {
    const response = await echo(post('x'.repeat(MAX_TOKEN_REQUEST_BYTES + 1), '10.0.0.2'));

    expect(response.status).toBe(413);
  });

  it('refuses the 31st request in a minute from one IP with a 429, and not another IP', async () => {
    for (let i = 0; i < 30; i++) {
      expect((await echo(post('{}', '10.0.0.3'))).status).toBe(200);
    }

    const limited = await echo(post('{}', '10.0.0.3'));

    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect((await echo(post('{}', '10.0.0.4'))).status).toBe(200);
  });

  it('lets an IP through again once a minute has passed on the clock it is given', async () => {
    for (let i = 0; i < 30; i++) await echo(post('{}', '10.0.0.5'), 1000);

    expect((await echo(post('{}', '10.0.0.5'), 60_999)).status).toBe(429);
    expect((await echo(post('{}', '10.0.0.5'), 61_000)).status).toBe(200);
  });
});
