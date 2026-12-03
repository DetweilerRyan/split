import { describe, expect, it } from 'vitest';
import { PUBLIC_SIGNALING_URLS, parsePublicEnv, parseServerEnv } from './env';

const KEY = 'NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY';
const BASE_URL = 'NEXT_PUBLIC_LIVEBLOCKS_BASE_URL';
const URLS = 'NEXT_PUBLIC_WEBRTC_SIGNALING_URLS';

describe('parsePublicEnv', () => {
  it("uses WebRTC, Liveblocks' own servers and the public signalling servers when no variable is set", () => {
    expect(parsePublicEnv({})).toStrictEqual({
      liveblocksPublicKey: null,
      liveblocksBaseUrl: null,
      signalingUrls: PUBLIC_SIGNALING_URLS,
    });
  });

  it.each(['', '   ', '\t\n'])('reads a blank key, %j, as not set', (key) => {
    expect(parsePublicEnv({ [KEY]: key }).liveblocksPublicKey).toBeNull();
  });

  it.each([
    ['pk_prod_abc123', 'pk_prod_abc123'],
    ['pk_dev_abc123', 'pk_dev_abc123'],
    ['  pk_dev_abc123\n', 'pk_dev_abc123'],
  ])('reads the Liveblocks public key %j as %j', (key, read) => {
    expect(parsePublicEnv({ [KEY]: key }).liveblocksPublicKey).toBe(read);
  });

  it.each(['sk_prod_abc123', 'pk_', 'pk_prod abc', 'abc123'])(
    "refuses a key, %j, that isn't a Liveblocks public key, naming the variable and its form",
    (key) => {
      expect(() => parsePublicEnv({ [KEY]: key })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${KEY} must be a Liveblocks public key, such as pk_prod_…, or be left unset for WebRTC.`,
        ),
      );
    },
  );

  it.each(['', '  '])("reads a blank Liveblocks server, %j, as Liveblocks' own", (url) => {
    expect(parsePublicEnv({ [BASE_URL]: url }).liveblocksBaseUrl).toBeNull();
  });

  it.each([
    ['http://localhost:1153', 'http://localhost:1153'],
    [' http://liveblocks:1153\n', 'http://liveblocks:1153'],
    ['https://liveblocks.example.com', 'https://liveblocks.example.com'],
  ])('reads the Liveblocks server %j as %j', (url, read) => {
    expect(parsePublicEnv({ [BASE_URL]: url }).liveblocksBaseUrl).toBe(read);
  });

  it.each(['localhost:1153', 'ws://localhost:1153', 'https://'])(
    "refuses a Liveblocks server, %j, that isn't an http:// or https:// URL, naming the variable and its form",
    (url) => {
      expect(() => parsePublicEnv({ [BASE_URL]: url })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${BASE_URL} must be an http:// or https:// URL, such as http://localhost:1153, or be left unset for Liveblocks' own servers.`,
        ),
      );
    },
  );

  it.each(['', ' ', ' , ,', ','])(
    'signals through the public servers when the list, %j, names none',
    (urls) => {
      expect(parsePublicEnv({ [URLS]: urls }).signalingUrls).toStrictEqual(PUBLIC_SIGNALING_URLS);
    },
  );

  it('signals through the listed servers, each trimmed, leaving out blank entries', () => {
    expect(
      parsePublicEnv({ [URLS]: ' wss://signal.example.com , ws://localhost:4444,, ' })
        .signalingUrls,
    ).toStrictEqual(['wss://signal.example.com', 'ws://localhost:4444']);
  });

  it.each(['ws://localhost:4444', 'ws://127.0.0.1:4444', 'ws://[::1]:4444'])(
    'accepts a local signalling server, %j',
    (url) => {
      expect(parsePublicEnv({ [URLS]: url }).signalingUrls).toStrictEqual([url]);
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
      expect(() => parsePublicEnv({ [URLS]: `wss://signal.example.com,${url}` })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${URLS} lists ${JSON.stringify(url)}, which isn't a wss:// URL, or a ws:// one to localhost. ` +
            'List wss:// URLs, separated by commas, or leave it unset for the public servers.',
        ),
      );
    },
  );

  it('names each malformed variable', () => {
    expect(() => parsePublicEnv({ [KEY]: 'secret', [URLS]: 'https://a.example' })).toThrow(
      new Error(
        'Some environment variables are malformed:\n' +
          `- ${KEY} must be a Liveblocks public key, such as pk_prod_…, or be left unset for WebRTC.\n` +
          `- ${URLS} lists "https://a.example", which isn't a wss:// URL, or a ws:// one to localhost. ` +
          'List wss:// URLs, separated by commas, or leave it unset for the public servers.',
      ),
    );
  });
});

describe('parseServerEnv', () => {
  const SECRET = 'LIVEBLOCKS_SECRET_KEY';

  it.each([
    ['sk_prod_abc123', 'sk_prod_abc123'],
    ['sk_localdev', 'sk_localdev'],
    ['  sk_dev_abc123\n', 'sk_dev_abc123'],
  ])("reads the secret key %j as %j, with Liveblocks' own servers by default", (key, read) => {
    expect(parseServerEnv({ [SECRET]: key })).toStrictEqual({
      liveblocksSecretKey: read,
      liveblocksBaseUrl: null,
    });
  });

  it('reads the base URL the browser reads', () => {
    expect(
      parseServerEnv({ [SECRET]: 'sk_localdev', [BASE_URL]: 'http://localhost:1153' }),
    ).toStrictEqual({
      liveblocksSecretKey: 'sk_localdev',
      liveblocksBaseUrl: 'http://localhost:1153',
    });
  });

  it.each([undefined, '', '  ', 'pk_prod_abc123', 'sk_', 'sk_prod abc'])(
    "refuses a secret key, %j, that's missing or isn't a Liveblocks secret key, naming the variable",
    (key) => {
      expect(() => parseServerEnv({ [SECRET]: key })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${SECRET} must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page.`,
        ),
      );
    },
  );
});
