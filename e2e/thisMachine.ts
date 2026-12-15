// The servers an actor's browser may reach: the app, at the tests' base URL, and the Liveblocks dev
// server, which in CI is a service container rather than localhost. e2e/screenplay/actor.ts routes
// everything else away, and playwright.config.ts stops the browser resolving any other host and port.

import { liveblocksDevServerUrl } from './liveblocksDevServer';

/** The URLs of the servers an actor's browser may reach: the app at `baseURL`, and the dev server. */
export function serversFor(baseURL: string): readonly string[] {
  return [baseURL, liveblocksDevServerUrl];
}

/**
 * The `host` of each server, name and port, as the URLs Playwright's routes give: an IPv6 address
 * keeps its brackets, and a default port is left out.
 */
export function allowedHosts(servers: readonly string[]): ReadonlySet<string> {
  return new Set(servers.map((server) => new URL(server).host));
}

/** A server's name and port, with the port always written, as Chromium's resolver rules see it. */
function hostAndPort(server: string): string {
  const { hostname, port, protocol } = new URL(server);
  const defaultPort = protocol === 'https:' || protocol === 'wss:' ? '443' : '80';
  return `${hostname}:${port === '' ? defaultPort : port}`;
}

/**
 * Chromium's `--host-resolver-rules`: each server's name and port maps to itself, and every other
 * lookup fails, IP addresses included. They stop what routes don't see, such as a worker's
 * WebSocket or WebTransport. An `EXCLUDE` rule would match a name at any port, so each server is
 * mapped to itself instead, port and all. net/dns/mapped_host_resolver.h documents the syntax.
 */
export function hostResolverRules(servers: readonly string[]): string {
  const own = [...new Set(servers.map(hostAndPort))].map((server) => `MAP ${server} ${server}`);
  return [...own, 'MAP * ^NOTFOUND'].join(', ');
}
