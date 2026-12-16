import { createSocket } from 'node:dgram';
import { type EventEmitter, once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer, type AddressInfo } from 'node:net';

import { chromium, expect, test as base } from '@playwright/test';

import { createActor, serversFrom } from './screenplay/actor';
import type { CastOptions } from './screenplay/fixtures';

// Every actor's browser may reach only the app and the dev server
// (docs/engineering/testing/end-to-end-testing.md): this checks that an actor's browser can't
// reach another server by any way a page has. The other host is a second address on
// this machine's loopback, which the actor treats as any other server, so the test sees what
// reaches it without anything leaving the machine. Another port on localhost stands for a server
// on this machine that's neither the app nor the dev server.
const otherHost = '127.0.0.2';

/** What reaches them when nothing stops it: one entry for each way `reachEveryWay` tries. */
const everyWay = [
  'TCP to 127.0.0.2: GET /by-fetch HTTP/1.1',
  'TCP to 127.0.0.2: GET /by-service-worker HTTP/1.1',
  'TCP to 127.0.0.2: GET /by-websocket HTTP/1.1',
  'TCP to 127.0.0.2: GET /by-worker-websocket HTTP/1.1',
  'TCP to 127.0.0.2: a STUN message, as TURN over TCP sends',
  'TCP to another port on localhost: GET /by-fetch HTTP/1.1',
  'TCP to another port on localhost: GET /by-worker-websocket HTTP/1.1',
  'UDP to 127.0.0.2: to the STUN port',
  'UDP to 127.0.0.2: to the WebTransport port',
];

/** A server's addresses for HTTP and WebSockets. */
type TcpServer = { readonly http: string; readonly webSocket: string };

/** The other servers' addresses, for each way a page reaches one. */
type OtherServers = {
  readonly otherHost: TcpServer;
  readonly anotherPort: TcpServer;
  readonly stun: string;
  readonly turnOverTcp: string;
  readonly webTransport: string;
};

/** A connection that reached a listener, and what it sent first, once it sends or closes. */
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
        `This machine has no ${otherHost}. Run the tests in the sandbox, ` +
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
    return Array.from({ length: count }, () => `UDP to ${otherHost}: to the ${label} port`);
  }

  return { port, settle, close: () => socket.close() };
}

/**
 * Listens for TCP on `address`. `settle` makes a last connection of its own and waits for it, then
 * for what each earlier connection sent first.
 */
async function listenForTcp(address: string, label: string) {
  const connections: Connection[] = [];
  let arrivedFrom: ((fromPort: number | undefined) => void) | undefined;
  const server = createServer((socket) => {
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
    arrivedFrom?.(socket.remotePort);
  });
  server.listen(0, address);
  await listening(server);
  const { port } = server.address() as AddressInfo;

  /** What each connection that arrived before the sentinel sent first. */
  async function settle(): Promise<readonly string[]> {
    const sentinel = connect(port, address);
    await once(sentinel, 'connect');
    const sentinelPort = sentinel.localPort;
    await new Promise<void>((resolve) => {
      arrivedFrom = (fromPort) => {
        if (fromPort === sentinelPort) resolve();
      };
      if (connections.some(({ fromPort }) => fromPort === sentinelPort)) resolve();
    });
    sentinel.destroy();
    const sent = await Promise.all(
      connections.filter(({ fromPort }) => fromPort !== sentinelPort).map(({ sent }) => sent),
    );
    return sent.map((what) => `TCP to ${label}: ${what}`);
  }

  return { port, settle, close: () => server.close() };
}

/**
 * Listens on the other host for TCP, as HTTP and WebSockets use, and UDP, as STUN and WebTransport
 * use, and on another port on localhost for TCP. `settle` sends a last connection or datagram to
 * each and waits for them. Each socket's queue is first in, first out, so everything that arrived
 * before them is counted.
 */
async function listenForOtherServers() {
  const tcp = await listenForTcp(otherHost, otherHost);
  const anotherPort = await listenForTcp('127.0.0.1', 'another port on localhost');
  const stun = await listenForUdp('STUN');
  const webTransport = await listenForUdp('WebTransport');
  const listeners = [tcp, anotherPort, stun, webTransport];

  async function settle(): Promise<readonly string[]> {
    const arrivals = await Promise.all(listeners.map((listener) => listener.settle()));
    return arrivals.flat();
  }

  function close() {
    for (const listener of listeners) listener.close();
  }

  const addresses: OtherServers = {
    otherHost: {
      http: `http://${otherHost}:${tcp.port}`,
      webSocket: `ws://${otherHost}:${tcp.port}`,
    },
    anotherPort: {
      http: `http://localhost:${anotherPort.port}`,
      webSocket: `ws://localhost:${anotherPort.port}`,
    },
    stun: `stun:${otherHost}:${stun.port}`,
    turnOverTcp: `turn:${otherHost}:${tcp.port}?transport=tcp`,
    webTransport: `https://${otherHost}:${webTransport.port}/`,
  };
  return { addresses, settle, close };
}

/** The service worker the page registers, which installs only once its own request has settled. */
function serviceWorkerReaching(others: OtherServers): string {
  const url = JSON.stringify(`${others.otherHost.http}/by-service-worker`);
  return `self.addEventListener('install', (event) => event.waitUntil(fetch(${url}).catch(() => undefined)));`;
}

const serviceWorkerPath = '/offline-probe-worker.js';

/**
 * Runs in the page: reaches for the other servers every way a page can, and waits for each. STUN
 * and WebTransport keep waiting for a host that never answers, but their first packets go at once.
 */
async function reachEveryWay(others: OtherServers): Promise<void> {
  function briefly(promise: Promise<unknown>) {
    return Promise.race([
      promise.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 1_000)),
    ]);
  }

  /** A worker's WebSocket, which no route sees. */
  async function workerWebSocket(url: string) {
    const source = `const socket = new WebSocket(${JSON.stringify(url)});
socket.addEventListener('close', () => postMessage('closed'));`;
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    await new Promise((resolve) => worker.addEventListener('message', resolve));
    worker.terminate();
  }

  for (const server of [others.otherHost, others.anotherPort]) {
    await fetch(`${server.http}/by-fetch`).catch(() => undefined);
    await workerWebSocket(`${server.webSocket}/by-worker-websocket`);
  }

  await new Promise((resolve) => {
    new WebSocket(`${others.otherHost.webSocket}/by-websocket`).addEventListener('close', resolve);
  });

  const registration = await navigator.serviceWorker
    // serviceWorkerPath: a function that runs in the page can't read the test's constants.
    .register('/offline-probe-worker.js')
    .catch(() => undefined);
  if (registration !== undefined) await navigator.serviceWorker.ready;

  try {
    const transport = new WebTransport(others.webTransport);
    await briefly(transport.ready);
    transport.close();
  } catch {
    // Refused before it started, or closed before it was ready.
  }

  // STUN over UDP, and TURN over TCP, which WebRTC still uses when it may not send UDP.
  const peer = new RTCPeerConnection({
    iceServers: [
      { urls: others.stun },
      { urls: others.turnOverTcp, username: 'probe', credential: 'probe' },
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
async function serveProbePage(others: OtherServers) {
  const server = createHttpServer((request, response) => {
    if (request.url === serviceWorkerPath) {
      response.setHeader('content-type', 'text/javascript');
      response.end(serviceWorkerReaching(others));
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

/** Playwright's test, with the dev server's address playwright.config.ts sets, as the cast has. */
const test = base.extend<object, Pick<CastOptions, 'liveblocksDevServerUrl'>>({
  liveblocksDevServerUrl: ['', { option: true, scope: 'worker' }],
});

test("an actor's browser reaches no other server, by any way a page has", async ({
  browser,
  baseURL,
  liveblocksDevServerUrl,
}) => {
  const servers = serversFrom(baseURL, liveblocksDevServerUrl);

  await test.step('every way reaches them from a browser nothing blocks', async () => {
    const other = await listenForOtherServers();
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

  await test.step("nothing reaches them from an actor's browser", async () => {
    const other = await listenForOtherServers();
    const actor = createActor('Probe', browser, servers, { lacksTemporal: false });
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
