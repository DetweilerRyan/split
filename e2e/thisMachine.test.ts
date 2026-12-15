import { describe, expect, it } from 'vitest';

import { allowedHosts, hostResolverRules } from './thisMachine';

describe('hostResolverRules', () => {
  it('maps each server to itself, port and all, before failing every other lookup', () => {
    expect(hostResolverRules(['http://localhost:3100', 'http://dev-server:1153'])).toBe(
      'MAP localhost:3100 localhost:3100, MAP dev-server:1153 dev-server:1153, MAP * ^NOTFOUND',
    );
  });

  it('writes a default port, which a URL leaves out', () => {
    expect(hostResolverRules(['http://app.test', 'https://secure.test/'])).toBe(
      'MAP app.test:80 app.test:80, MAP secure.test:443 secure.test:443, MAP * ^NOTFOUND',
    );
  });

  it('keeps an IPv6 address in brackets, as Chromium writes a host and port', () => {
    expect(hostResolverRules(['http://[::1]:3100/'])).toBe(
      'MAP [::1]:3100 [::1]:3100, MAP * ^NOTFOUND',
    );
  });

  it('names a server once when two URLs share its host and port', () => {
    expect(hostResolverRules(['http://localhost:3100/', 'http://localhost:3100/room'])).toBe(
      'MAP localhost:3100 localhost:3100, MAP * ^NOTFOUND',
    );
  });
});

describe('allowedHosts', () => {
  it("gives each server's host as a URL does, brackets kept and a default port left out", () => {
    expect(
      allowedHosts(['http://localhost:3100', 'http://[::1]:1154', 'http://app.test:80']),
    ).toEqual(new Set(['localhost:3100', '[::1]:1154', 'app.test']));
  });
});
