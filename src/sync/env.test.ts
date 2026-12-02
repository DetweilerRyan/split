import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUBLIC_SIGNALING_URLS, parseEnv } from './env';

const KEY = 'NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY';
const URLS = 'NEXT_PUBLIC_WEBRTC_SIGNALING_URLS';

describe('parseEnv', () => {
  it('uses WebRTC and the public signalling servers when neither variable is set', () => {
    expect(parseEnv({})).toStrictEqual({
      liveblocksPublicKey: null,
      signalingUrls: PUBLIC_SIGNALING_URLS,
    });
  });

  it.each(['', '   ', '\t\n'])('reads a blank key, %j, as not set', (key) => {
    expect(parseEnv({ [KEY]: key }).liveblocksPublicKey).toBeNull();
  });

  it.each([
    ['pk_prod_abc123', 'pk_prod_abc123'],
    ['pk_dev_abc123', 'pk_dev_abc123'],
    ['  pk_dev_abc123\n', 'pk_dev_abc123'],
  ])('reads the Liveblocks public key %j as %j', (key, read) => {
    expect(parseEnv({ [KEY]: key }).liveblocksPublicKey).toBe(read);
  });

  it.each(['sk_prod_abc123', 'pk_', 'pk_prod abc', 'abc123'])(
    "refuses a key, %j, that isn't a Liveblocks public key, naming the variable and its form",
    (key) => {
      expect(() => parseEnv({ [KEY]: key })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${KEY} must be a Liveblocks public key, such as pk_prod_…, or be left unset for WebRTC.`,
        ),
      );
    },
  );

  it.each(['', ' ', ' , ,', ','])(
    'signals through the public servers when the list, %j, names none',
    (urls) => {
      expect(parseEnv({ [URLS]: urls }).signalingUrls).toStrictEqual(PUBLIC_SIGNALING_URLS);
    },
  );

  it('signals through the listed servers, each trimmed, leaving out blank entries', () => {
    expect(
      parseEnv({ [URLS]: ' wss://signal.example.com , ws://localhost:4444,, ' }).signalingUrls,
    ).toStrictEqual(['wss://signal.example.com', 'ws://localhost:4444']);
  });

  it.each(['ws://localhost:4444', 'ws://127.0.0.1:4444', 'ws://[::1]:4444'])(
    'accepts a local signalling server, %j, as the end-to-end tests run',
    (url) => {
      expect(parseEnv({ [URLS]: url }).signalingUrls).toStrictEqual([url]);
    },
  );

  it.each([
    'https://signal.example.com',
    'signal.example.com',
    'wss:/signal.example.com',
    'wss://',
    // A browser refuses ws:// to a remote host from an HTTPS page, so the app couldn't sync.
    'ws://signal.example.com',
    'WS://localhost:4444',
  ])(
    "refuses a signalling server, %j, that isn't a wss:// URL, or a ws:// one to localhost, naming the variable and its form",
    (url) => {
      expect(() => parseEnv({ [URLS]: `wss://signal.example.com,${url}` })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${URLS} lists ${JSON.stringify(url)}, which isn't a wss:// URL, or a ws:// one to localhost. ` +
            'List wss:// URLs, separated by commas, or leave it unset for the public servers.',
        ),
      );
    },
  );

  it('names each malformed variable', () => {
    expect(() => parseEnv({ [KEY]: 'secret', [URLS]: 'https://a.example' })).toThrow(
      new Error(
        'Some environment variables are malformed:\n' +
          `- ${KEY} must be a Liveblocks public key, such as pk_prod_…, or be left unset for WebRTC.\n` +
          `- ${URLS} lists "https://a.example", which isn't a wss:// URL, or a ws:// one to localhost. ` +
          'List wss:// URLs, separated by commas, or leave it unset for the public servers.',
      ),
    );
  });
});

describe('next.config.ts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('checks the environment when it loads, so a malformed value fails the build (#183)', async () => {
    vi.stubEnv(KEY, 'sk_prod_secret');
    vi.resetModules();
    await expect(import('../../next.config')).rejects.toThrow(`- ${KEY} must be a Liveblocks`);
  });

  it('loads when the environment is well formed', async () => {
    vi.stubEnv(KEY, 'pk_prod_abc123');
    vi.resetModules();
    await expect(import('../../next.config')).resolves.toHaveProperty('default');
  });
});
