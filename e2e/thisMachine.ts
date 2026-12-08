// The servers an actor's browser may reach: the app, at the tests' base URL, and the Liveblocks dev
// server, which in CI is a service container rather than localhost. e2e/screenplay/actor.ts routes
// everything else away, and playwright.config.ts stops the browser resolving any other host.
import { liveblocksDevServerUrl } from './liveblocksDevServer';

/** The app's and the dev server's URLs, for the app at `baseURL`. */
function servers(baseURL: string): readonly URL[] {
  return [new URL(baseURL), new URL(liveblocksDevServerUrl)];
}

/**
 * The `host` (name and port) of each server an actor's browser may reach, as the URLs Playwright
 * routes give it, so an IPv6 address keeps its brackets.
 */
export function allowedHosts(baseURL: string): ReadonlySet<string> {
  return new Set(servers(baseURL).map(({ host }) => host));
}

/**
 * Chromium's `--host-resolver-rules`, which fail every host's lookup but the servers', IP addresses
 * included. They stop what routes don't see, such as a worker's WebSocket or WebTransport. The
 * `^NOTFOUND` form is the one net/dns/mapped_host_resolver.h documents. The rules match an IPv6
 * address without its brackets, which a URL's `hostname` keeps, so they're taken off.
 */
export function hostResolverRules(baseURL: string): string {
  const names = new Set(
    servers(baseURL).map(({ hostname }) =>
      hostname.startsWith('[') ? hostname.slice(1, -1) : hostname,
    ),
  );
  return ['MAP * ^NOTFOUND', ...[...names].map((name) => `EXCLUDE ${name}`)].join(', ');
}
