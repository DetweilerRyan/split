import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { connect, createServer, type AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { createActor } from './screenplay/actor';

// Tests stay offline (docs/engineering/testing/end-to-end-testing.md): this checks that an actor's
// browser can't reach another host by any way a page has. The other host is a second address on
// this machine's loopback, which the actor treats as any other host, so the test sees what
// reaches it without anything leaving the machine.
const otherHost = '127.0.0.2';

/** A connection that reached the other host, and the first line it sent, once it sends one. */
type Connection = { readonly fromPort: number | undefined; readonly firstLine: string | undefined };

/**
 * Listens on the other host for TCP, as HTTP and WebSockets use, and UDP, as STUN uses. `settle`
 * makes a last connection and sends a last datagram of its own, and waits for both to arrive. Each
 * socket's queue is first in, first out, so everything that arrived before them is counted then.
 */
async function listenOnOtherHost() {
  const connections: Connection[] = [];
  const datagrams: string[] = [];
  let tcpArrivedFrom: ((fromPort: number | undefined) => void) | undefined;
  let udpSentinelArrived: (() => void) | undefined;
  const tcp = createServer((socket) => {
    const index = connections.push({ fromPort: socket.remotePort, firstLine: undefined }) - 1;
    tcpArrivedFrom?.(socket.remotePort);
    socket.once('data', (data) => {
      connections[index] = {
        fromPort: socket.remotePort,
        firstLine: data.toString().split('\r\n')[0],
      };
      socket.destroy();
    });
  });
  tcp.listen(0, otherHost);
  await once(tcp, 'listening');
  const udp = createSocket('udp4', (message) => {
    if (message.toString() === 'sentinel') udpSentinelArrived?.();
    else datagrams.push('UDP: a datagram, such as a STUN request');
  });
  udp.bind(0, otherHost);
  await once(udp, 'listening');
  const tcpPort = (tcp.address() as AddressInfo).port;
  const udpPort = udp.address().port;

  /** Everything that reached the other host before the sentinels did. */
  async function settle(): Promise<readonly string[]> {
    const sentinel = connect(tcpPort, otherHost);
    await once(sentinel, 'connect');
    const sentinelPort = sentinel.localPort;
    const tcpArrived = new Promise<void>((resolve) => {
      tcpArrivedFrom = (fromPort) => {
        if (fromPort === sentinelPort) resolve();
      };
      if (connections.some(({ fromPort }) => fromPort === sentinelPort)) resolve();
    });
    const udpArrived = new Promise<void>((resolve) => (udpSentinelArrived = resolve));
    udp.send('sentinel', udpPort, otherHost);
    await Promise.all([tcpArrived, udpArrived]);
    sentinel.destroy();
    return [
      ...connections
        .filter(({ fromPort }) => fromPort !== sentinelPort)
        .map(({ firstLine }) => `TCP: ${firstLine ?? 'a connection that sent nothing'}`),
      ...datagrams,
    ];
  }

  function close() {
    tcp.close();
    udp.close();
  }

  return {
    http: `http://${otherHost}:${tcpPort}`,
    webSocket: `ws://${otherHost}:${tcpPort}`,
    stun: `stun:${otherHost}:${udpPort}`,
    settle,
    close,
  };
}

/** The other host's addresses, for each way a page reaches a host. */
type OtherHost = { readonly http: string; readonly webSocket: string; readonly stun: string };

/** Runs in the page: reaches for the other host every way a page can, and waits for each. */
async function reachEveryWay(otherHost: OtherHost): Promise<void> {
  await fetch(`${otherHost.http}/by-fetch`).catch(() => undefined);

  await new Promise((resolve) => {
    new WebSocket(`${otherHost.webSocket}/by-websocket`).addEventListener('close', resolve);
  });

  const preconnect = document.createElement('link');
  preconnect.rel = 'preconnect';
  preconnect.href = otherHost.http;
  document.head.append(preconnect);

  // A worker that installs only once its own request has settled.
  const registration = await navigator.serviceWorker
    .register('/offline-probe-worker.js')
    .catch(() => undefined);
  if (registration !== undefined) await navigator.serviceWorker.ready;

  const peer = new RTCPeerConnection({ iceServers: [{ urls: otherHost.stun }] });
  peer.createDataChannel('probe');
  const gathered = new Promise((resolve) => {
    peer.addEventListener('icegatheringstatechange', () => {
      if (peer.iceGatheringState === 'complete') resolve(undefined);
    });
  });
  await peer.setLocalDescription(await peer.createOffer());
  // Gathering ends at once when WebRTC sends no UDP. When it does send, gathering waits for the
  // other host, which never answers, but its first request has gone long before the time limit.
  await Promise.race([gathered, new Promise((resolve) => setTimeout(resolve, 5_000))]);
  peer.close();
}

test("an actor's browser reaches no other host, by any way a page has", async ({
  browser,
  baseURL,
}) => {
  if (baseURL === undefined) throw new Error('playwright.config.ts must set use.baseURL.');
  const other = await listenOnOtherHost();
  const actor = createActor('Probe', browser, baseURL, { lacksTemporal: false });
  try {
    const page = await actor.browseTheWeb();
    await page.context().route('/offline-probe-worker.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `self.addEventListener('install', (event) => event.waitUntil(fetch('${other.http}/by-worker').catch(() => undefined)));`,
      }),
    );
    await page.goto('/');
    await page.evaluate(reachEveryWay, {
      http: other.http,
      webSocket: other.webSocket,
      stun: other.stun,
    });
    expect(await other.settle()).toEqual([]);
  } finally {
    await actor.exit();
    other.close();
  }
});
