import { createSocket } from 'node:dgram';
import { type EventEmitter, once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer, type AddressInfo } from 'node:net';
import { chromium, expect, test } from '@playwright/test';
import { createActor } from './screenplay/actor';
import { hostResolverRules } from './thisMachine';

// Tests stay offline (docs/engineering/testing/end-to-end-testing.md): this checks that an actor's
// browser can't reach another host by any way a page has. The other host is a second address on
// this machine's loopback, which the actor treats as any other host, so the test sees what
// reaches it without anything leaving the machine.
const otherHost = '127.0.0.2';

/** What reaches the other host when nothing stops it: one entry for each way `reachEveryWay` tries. */
const everyWay = [
  'TCP: GET /by-fetch HTTP/1.1',
  'TCP: GET /by-service-worker HTTP/1.1',
  'TCP: GET /by-websocket HTTP/1.1',
  'TCP: GET /by-worker-websocket HTTP/1.1',
  'TCP: a STUN message, as TURN over TCP sends',
  'UDP: to the STUN port',
  'UDP: to the WebTransport port',
];

/** The other host's addresses, for each way a page reaches a host. */
type OtherHost = {
  readonly http: string;
  readonly webSocket: string;
  readonly stun: string;
  readonly turnOverTcp: string;
  readonly webTransport: string;
};

/** A connection that reached the other host, and what it sent first, once it sends or closes. */
type Connection = { readonly fromPort: number | undefined; readonly sent: Promise<string> };

/** What a connection sent first, read one character a byte: a STUN message, or an HTTP line. */
function whatItSent(bytes: string): string {
  // A STUN message, as TURN sends over TCP, carries this magic cookie in bytes 4 to 7 (RFC 8489).
  if (bytes.slice(4, 8) === '\x21\x12\xa4\x42') return 'a STUN message, as TURN over TCP sends';
  return bytes.split('\r\n')[0] ?? '';
}

/** Waits for `emitter` to listen, naming the fix when this machine has no `127.0.0.2`. */
async function listening(emitter: EventEmitter): Promise<void> {
  try {
    await once(emitter, 'listening');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EADDRNOTAVAIL')
      throw new Error(
        `This machine has no ${otherHost}. Run the tests in the sandbox or the dev container, ` +
          `or on macOS add it with: sudo ifconfig lo0 alias ${otherHost} up`,
        { cause: error },
      );
    throw error;
  }
}

/** Listens for UDP on the other host. `settle` sends a datagram of its own and waits for it. */
async function listenForUdp(label: string) {
  let count = 0;
  let sentinelArrived: (() => void) | undefined;
  const socket = createSocket('udp4', (message) => {
    if (message.toString() === 'sentinel') sentinelArrived?.();
    else count += 1;
  });
  socket.bind(0, otherHost);
  await listening(socket);
  const { port } = socket.address();

  /** One entry for each datagram that arrived before the sentinel. */
  async function settle(): Promise<readonly string[]> {
    const arrived = new Promise<void>((resolve) => (sentinelArrived = resolve));
    socket.send('sentinel', port, otherHost);
    await arrived;
    return Array.from({ length: count }, () => `UDP: to the ${label} port`);
  }

  return { port, settle, close: () => socket.close() };
}

/**
 * Listens on the other host for TCP, as HTTP and WebSockets use, and UDP, as STUN and WebTransport
 * use. `settle` makes a last connection and sends a last datagram to each port, and waits for them.
 * Each socket's queue is first in, first out, so everything that arrived before them is counted.
 */
async function listenOnOtherHost() {
  const connections: Connection[] = [];
  let tcpArrivedFrom: ((fromPort: number | undefined) => void) | undefined;
  const tcp = createServer((socket) => {
    const sent = new Promise<string>((resolve) => {
      socket.once('data', (data) => {
        resolve(whatItSent(Buffer.from(data).toString('latin1')));
        socket.destroy();
      });
      socket.once('close', () => resolve('a connection that sent nothing'));
      // A connection that stays open and silent still counts, without holding the test up.
      setTimeout(() => resolve('a connection that sent nothing'), 2_000);
    });
    connections.push({ fromPort: socket.remotePort, sent });
    tcpArrivedFrom?.(socket.remotePort);
  });
  tcp.listen(0, otherHost);
  await listening(tcp);
  const tcpPort = (tcp.address() as AddressInfo).port;
  const stun = await listenForUdp('STUN');
  const webTransport = await listenForUdp('WebTransport');

  /** Everything that reached the other host before the sentinels did. */
  async function settleTcp(): Promise<readonly string[]> {
    const sentinel = connect(tcpPort, otherHost);
    await once(sentinel, 'connect');
    const sentinelPort = sentinel.localPort;
    await new Promise<void>((resolve) => {
      tcpArrivedFrom = (fromPort) => {
        if (fromPort === sentinelPort) resolve();
      };
      if (connections.some(({ fromPort }) => fromPort === sentinelPort)) resolve();
    });
    sentinel.destroy();
    const sent = await Promise.all(
      connections.filter(({ fromPort }) => fromPort !== sentinelPort).map(({ sent }) => sent),
    );
    return sent.map((what) => `TCP: ${what}`);
  }

  async function settle(): Promise<readonly string[]> {
    const arrivals = await Promise.all([settleTcp(), stun.settle(), webTransport.settle()]);
    return arrivals.flat();
  }

  function close() {
    tcp.close();
    stun.close();
    webTransport.close();
  }

  const addresses: OtherHost = {
    http: `http://${otherHost}:${tcpPort}`,
    webSocket: `ws://${otherHost}:${tcpPort}`,
    stun: `stun:${otherHost}:${stun.port}`,
    turnOverTcp: `turn:${otherHost}:${tcpPort}?transport=tcp`,
    webTransport: `https://${otherHost}:${webTransport.port}/`,
  };
  return { addresses, settle, close };
}

/** The service worker the page registers, which installs only once its own request has settled. */
function serviceWorkerReaching(otherHost: OtherHost): string {
  const url = JSON.stringify(`${otherHost.http}/by-service-worker`);
  return `self.addEventListener('install', (event) => event.waitUntil(fetch(${url}).catch(() => undefined)));`;
}

const serviceWorkerPath = '/offline-probe-worker.js';

/**
 * Runs in the page: reaches for the other host every way a page can, and waits for each. STUN and
 * WebTransport keep waiting for a host that never answers, but their first packets go at once.
 */
async function reachEveryWay(otherHost: OtherHost): Promise<void> {
  function briefly(promise: Promise<unknown>) {
    return Promise.race([
      promise.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 1_000)),
    ]);
  }

  await fetch(`${otherHost.http}/by-fetch`).catch(() => undefined);

  await new Promise((resolve) => {
    new WebSocket(`${otherHost.webSocket}/by-websocket`).addEventListener('close', resolve);
  });

  // A worker's WebSocket, which no route sees.
  const workerSource = `const socket = new WebSocket(${JSON.stringify(`${otherHost.webSocket}/by-worker-websocket`)});
socket.addEventListener('close', () => postMessage('closed'));`;
  const worker = new Worker(
    URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })),
  );
  await new Promise((resolve) => worker.addEventListener('message', resolve));
  worker.terminate();

  const registration = await navigator.serviceWorker
    // serviceWorkerPath: a function that runs in the page can't read the test's constants.
    .register('/offline-probe-worker.js')
    .catch(() => undefined);
  if (registration !== undefined) await navigator.serviceWorker.ready;

  try {
    const transport = new WebTransport(otherHost.webTransport);
    await briefly(transport.ready);
    transport.close();
  } catch {
    // Refused before it started, or closed before it was ready.
  }

  // STUN over UDP, and TURN over TCP, which WebRTC still uses when it may not send UDP.
  const peer = new RTCPeerConnection({
    iceServers: [
      { urls: otherHost.stun },
      { urls: otherHost.turnOverTcp, username: 'probe', credential: 'probe' },
    ],
  });
  peer.createDataChannel('probe');
  const gathered = new Promise((resolve) => {
    peer.addEventListener('icegatheringstatechange', () => {
      if (peer.iceGatheringState === 'complete') resolve(undefined);
    });
  });
  await peer.setLocalDescription(await peer.createOffer());
  await briefly(gathered);
  peer.close();
}

/** A page on this machine, with the service worker, for a browser that nothing blocks. */
async function serveProbePage(otherHost: OtherHost) {
  const server = createHttpServer((request, response) => {
    if (request.url === serviceWorkerPath) {
      response.setHeader('content-type', 'text/javascript');
      response.end(serviceWorkerReaching(otherHost));
    } else {
      response.setHeader('content-type', 'text/html');
      response.end('<!doctype html><title>Probe</title>');
    }
  });
  server.listen(0, '127.0.0.1');
  await listening(server);
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: () => server.close(),
  };
}

test("an actor's browser reaches no other host, by any way a page has", async ({
  browser,
  baseURL,
}) => {
  if (baseURL === undefined) throw new Error('playwright.config.ts must set use.baseURL.');

  await test.step('every way reaches the other host from a browser nothing blocks', async () => {
    const other = await listenOnOtherHost();
    const site = await serveProbePage(other.addresses);
    // The test runner launches with the config's launch options unless they're overridden.
    const unblocked = await chromium.launch({ args: [] });
    try {
      const page = await unblocked.newPage();
      await page.goto(site.url);
      await page.evaluate(reachEveryWay, other.addresses);
      expect([...new Set(await other.settle())].sort()).toEqual(everyWay);
    } finally {
      await unblocked.close();
      site.close();
      other.close();
    }
  });

  await test.step("nothing reaches it from an actor's browser", async () => {
    const other = await listenOnOtherHost();
    const actor = createActor('Probe', browser, baseURL, { lacksTemporal: false });
    try {
      const page = await actor.browseTheWeb();
      await page.context().route(serviceWorkerPath, (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: serviceWorkerReaching(other.addresses),
        }),
      );
      await page.goto('/');
      await page.evaluate(reachEveryWay, other.addresses);
      expect(await other.settle()).toEqual([]);
    } finally {
      await actor.exit();
      other.close();
    }
  });
});

test('the resolver rules name an IPv6 server by its address, without brackets', () => {
  // Chromium matches the rules against a host without its brackets, so `[::1]` would exclude nothing.
  const rules = hostResolverRules('http://[::1]:3100/').split(', ');
  expect(rules).toContain('EXCLUDE ::1');
  expect(rules).not.toContain('EXCLUDE [::1]');
});
