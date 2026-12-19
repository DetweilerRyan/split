import { describe, expect, it } from 'vitest';

import { isRateLimited } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import { type GuardTokenRequestConfig, guardTokenRequest } from './roomTokenGuard';

/** The real limits, on a monotonic clock that reads `time`. */
function depsAt(time: number) {
  return { clock: { now: () => time }, readCapped, isRateLimited };
}

/** The route's limits: a 1 KiB body, and 30 token requests a minute for each client. */
const config = { route: 'tokens', maxBodyBytes: 1024, limit: 30, windowMs: 60_000 };

/**
 * The guard's refusal, or an answer holding the body it accepted, at `time` on the clock, with
 * the limits `limits` sets.
 */
async function echo(
  request: Request,
  time = 0,
  limits: GuardTokenRequestConfig = config,
): Promise<Response> {
  const guarded = await guardTokenRequest(request, depsAt(time), limits);
  return guarded.status === 'refused' ? guarded.response : new Response(guarded.body);
}

function post(body: string, ip: string) {
  return new Request('https://x.test/api/liveblocks-auth', {
    method: 'POST',
    body,
    headers: { 'x-real-ip': ip },
  });
}

describe('guardTokenRequest', () => {
  it('passes the body on unchanged', async () => {
    const response = await echo(post('{"room":"r"}', '10.0.0.1'));

    expect(await response.text()).toBe('{"room":"r"}');
  });

  it('refuses a body over the cap with a 413', async () => {
    const response = await echo(post('x'.repeat(config.maxBodyBytes + 1), '10.0.0.2'));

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

  it('caps the body and counts the requests by the limits it is given', async () => {
    const tight = { route: 'tokens', maxBodyBytes: 8, limit: 2, windowMs: 5000 };
    expect((await echo(post('{"room":"r"}', '10.0.0.6'), 0, tight)).status).toBe(413);
    for (let i = 0; i < 2; i++) await echo(post('{}', '10.0.0.7'), 1000, tight);

    const limited = await echo(post('{}', '10.0.0.7'), 5999, tight);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('5');
    expect(limited.headers.get('RateLimit-Limit')).toBe('2');
    expect((await echo(post('{}', '10.0.0.7'), 6000, tight)).status).toBe(200);
  });

  it("counts each route's requests apart", async () => {
    const once = { ...config, limit: 1 };
    expect((await echo(post('{}', '10.0.0.8'), 0, once)).status).toBe(200);
    expect((await echo(post('{}', '10.0.0.8'), 0, once)).status).toBe(429);
    expect((await echo(post('{}', '10.0.0.8'), 0, { ...once, route: 'others' })).status).toBe(200);
  });
});
