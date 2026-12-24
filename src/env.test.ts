import { describe, expect, it } from 'vitest';

import {
  checkDeployedEnv,
  mcpServerUrl,
  parsePublicEnv,
  roomPassKey,
  serverEnv,
  throwawayDistDir,
} from './env';

const CONVEX_URL = 'NEXT_PUBLIC_CONVEX_URL';
const PASS_KEY = 'ROOM_PASS_PRIVATE_KEY';
const TAP_GUARD = 'NEXT_PUBLIC_TAP_GUARD';

/** A key of the form `node scripts/room-pass-keys.ts` prints, whose `d` is the secret. */
const key = { kty: 'EC', crv: 'P-256', kid: 'k', x: 'x', y: 'y', d: 'the-secret-d' };
const keyText = JSON.stringify(key);

const CONVEX_URL_MALFORMED = `- ${CONVEX_URL} must be the http:// or https:// URL of a Convex deployment, such as https://happy-animal-123.convex.cloud.`;
const PASS_KEY_MALFORMED = `- ${PASS_KEY} must be the private key \`node scripts/room-pass-keys.ts\` prints.`;

/** Texts that aren't an `http://` or `https://` URL, which no Convex deployment has. */
const notHttpUrls = [
  'localhost:3210',
  'happy-animal-123.convex.cloud',
  'ws://127.0.0.1:3210',
  'wss://happy-animal-123.convex.cloud',
  'https://',
  'shttp://127.0.0.1:3210',
  'httpx://127.0.0.1:3210',
];

/** The message of the error `read` throws. */
function messageOf(read: () => unknown): string {
  try {
    read();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'nothing was thrown';
}

describe('parsePublicEnv', () => {
  it('names no Convex deployment, and guards taps, when no variable is set', () => {
    expect(parsePublicEnv({})).toStrictEqual({ convexUrl: null, tapGuard: 'on' });
  });

  it.each([
    ['', 'on'],
    ['on', 'on'],
    [' off\n', 'off'],
  ])('reads the tap guard setting %j as %j', (setting, read) => {
    expect(parsePublicEnv({ [TAP_GUARD]: setting }).tapGuard).toBe(read);
  });

  it.each(['no', 'OFF', 'false'])(
    'refuses a tap guard setting, %j, that isn’t on or off, naming the variable and its form',
    (setting) => {
      expect(() => parsePublicEnv({ [TAP_GUARD]: setting })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${TAP_GUARD} must be on or off, or be left unset for on.`,
        ),
      );
    },
  );

  it.each(['', '  ', '\n'])('reads a blank Convex deployment, %j, as none', (url) => {
    expect(parsePublicEnv({ [CONVEX_URL]: url }).convexUrl).toBeNull();
  });

  it.each([
    ['http://127.0.0.1:3210', 'http://127.0.0.1:3210'],
    [' http://convex:3210\n', 'http://convex:3210'],
    ['https://happy-animal-123.convex.cloud', 'https://happy-animal-123.convex.cloud'],
  ])('reads the Convex deployment %j as %j', (url, read) => {
    expect(parsePublicEnv({ [CONVEX_URL]: url }).convexUrl).toBe(read);
  });

  it.each(notHttpUrls)(
    "refuses a Convex deployment, %j, that isn't an http:// or https:// URL, naming the variable and its form",
    (url) => {
      expect(() => parsePublicEnv({ [CONVEX_URL]: url })).toThrow(
        new Error(`Some environment variables are malformed:\n${CONVEX_URL_MALFORMED}`),
      );
    },
  );

  it('names each malformed variable', () => {
    expect(() => parsePublicEnv({ [CONVEX_URL]: 'ws://a', [TAP_GUARD]: 'no' })).toThrow(
      new Error(
        `Some environment variables are malformed:\n${CONVEX_URL_MALFORMED}\n` +
          `- ${TAP_GUARD} must be on or off, or be left unset for on.`,
      ),
    );
  });
});

describe('serverEnv', () => {
  it('reads the key room passes are signed with, and the Convex deployment', () => {
    expect(
      serverEnv({ [PASS_KEY]: keyText, [CONVEX_URL]: 'https://happy-animal-123.convex.cloud' }),
    ).toStrictEqual({ roomPassKey: key, convexUrl: 'https://happy-animal-123.convex.cloud' });
  });

  it('reads each with or without spaces around it', () => {
    expect(
      serverEnv({ [PASS_KEY]: `  ${keyText}\n`, [CONVEX_URL]: ' http://127.0.0.1:3210\n' }),
    ).toStrictEqual({ roomPassKey: key, convexUrl: 'http://127.0.0.1:3210' });
  });

  it.each([undefined, '', '  ', ...notHttpUrls])(
    "refuses a Convex deployment, %j, that's missing or isn't an http:// or https:// URL, naming the variable",
    (url) => {
      expect(() => serverEnv({ [PASS_KEY]: keyText, [CONVEX_URL]: url })).toThrow(
        new Error(`Some environment variables are malformed:\n${CONVEX_URL_MALFORMED}`),
      );
    },
  );

  it.each([
    undefined,
    '',
    '  ',
    'sk_prod_abc123',
    '"a-secret"',
    JSON.stringify({ ...key, d: undefined }),
    JSON.stringify({ ...key, kid: '' }),
    JSON.stringify({ ...key, crv: 'P-384' }),
    JSON.stringify({ ...key, kty: 'RSA' }),
  ])("refuses a key, %j, that's missing or isn't a key, naming the variable", (text) => {
    expect(() => serverEnv({ [PASS_KEY]: text, [CONVEX_URL]: 'http://127.0.0.1:3210' })).toThrow(
      new Error(`Some environment variables are malformed:\n${PASS_KEY_MALFORMED}`),
    );
  });

  it('names each malformed variable', () => {
    expect(() => serverEnv({ [PASS_KEY]: 'sk_prod_abc123', [CONVEX_URL]: 'ws://a' })).toThrow(
      new Error(
        `Some environment variables are malformed:\n${PASS_KEY_MALFORMED}\n${CONVEX_URL_MALFORMED}`,
      ),
    );
  });

  it.each([
    ['a key on another curve', JSON.stringify({ ...key, crv: 'P-384' })],
    ['a key cut short', keyText.slice(0, -1)],
    ['text that is no key', 'the-secret-d'],
  ])("never shows the key's value in its error, for %s", (_what, text) => {
    const message = messageOf(() => serverEnv({ [PASS_KEY]: text, [CONVEX_URL]: 'ws://a' }));

    expect(message).toContain(PASS_KEY);
    expect(message).not.toContain('the-secret-d');
  });
});

describe('roomPassKey', () => {
  it('reads the key, with or without spaces around it', () => {
    const text = `  ${keyText}\n`;
    expect(roomPassKey({ [PASS_KEY]: text })).toStrictEqual(key);
  });

  it('reads the key with no Convex deployment set, since signing a pass reaches none', () => {
    expect(roomPassKey({ [PASS_KEY]: keyText, [CONVEX_URL]: '' })).toStrictEqual(key);
  });

  it.each([
    undefined,
    '',
    'sk_prod_abc123',
    JSON.stringify({ ...key, d: undefined }),
    JSON.stringify({ ...key, crv: 'P-384' }),
  ])("refuses %j, which isn't a key, naming the variable and not its value", (text) => {
    expect(() => roomPassKey({ [PASS_KEY]: text })).toThrow(
      new Error(`Some environment variables are malformed:\n${PASS_KEY_MALFORMED}`),
    );
  });
});

const PRODUCTION_HOST = 'VERCEL_PROJECT_PRODUCTION_URL';

describe('mcpServerUrl', () => {
  it.each([{}, { [PRODUCTION_HOST]: '' }, { [PRODUCTION_HOST]: '  ' }])(
    "gives the local server's address when Vercel sets no host: %j",
    (variables) => {
      expect(mcpServerUrl(variables)).toBe('http://localhost:3000/api/mcp');
    },
  );

  it.each([
    ['split.detweiler.me', 'https://split.detweiler.me/api/mcp'],
    [' split-abc.vercel.app\n', 'https://split-abc.vercel.app/api/mcp'],
  ])("gives the address on production's host %j: %j", (host, address) => {
    expect(mcpServerUrl({ [PRODUCTION_HOST]: host })).toBe(address);
  });

  it.each(['https://split.detweiler.me', 'split.detweiler.me/api', 'split detweiler.me'])(
    'refuses a host, %j, that holds more than a host, naming the variable and its form',
    (host) => {
      expect(() => mcpServerUrl({ [PRODUCTION_HOST]: host })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${PRODUCTION_HOST} must be a host with no protocol, such as split.detweiler.me, as Vercel sets it, or be left unset for a local build.`,
        ),
      );
    },
  );
});

describe('throwawayDistDir', () => {
  const FOLDER = 'THROWAWAY_DIST_DIR';

  it.each([{}, { [FOLDER]: '' }, { [FOLDER]: ' \n' }])(
    'builds into .next when no folder is set: %j',
    (variables) => {
      expect(throwawayDistDir(variables)).toBeNull();
    },
  );

  it.each([
    ['.next-entry-imports-a1b2c3', '.next-entry-imports-a1b2c3'],
    [' .next-entry-imports-X_9-z\n', '.next-entry-imports-X_9-z'],
  ])('gives the folder %j as %j', (folder, name) => {
    expect(throwawayDistDir({ [FOLDER]: folder })).toBe(name);
  });

  /** The error for a value that isn't a folder with the check's prefix. */
  const REFUSED = new Error(
    'Some environment variables are malformed:\n' +
      `- ${FOLDER} must name a folder at the project's root that starts with .next-entry-imports-, such as .next-entry-imports-a1b2c3, since Next empties it, or be left unset to build into .next.`,
  );

  it.each(['src', 'victim', 'app', 'node_modules', '.next', 'build_2', '.next-entry-imports-'])(
    'refuses %j, a folder without the prefix or a name after it, which Next would empty (#318)',
    (folder) => {
      expect(() => throwawayDistDir({ [FOLDER]: folder })).toThrow(REFUSED);
    },
  );

  it.each([
    '..',
    '.',
    '../outside',
    'a/b',
    'a\\b',
    '/tmp/build',
    'C:\\build',
    'a b',
    '.next-entry-imports-a/b',
    '.next-entry-imports-a\\b',
    '.next-entry-imports-..',
    // The prefix after another folder, or after another character than the dot (#318, round 2).
    '../.next-entry-imports-a1b2c3',
    'src/.next-entry-imports-a1b2c3',
    '/tmp/.next-entry-imports-a1b2c3',
    'xnext-entry-imports-a1b2c3',
  ])(
    "refuses %j, which isn't a folder's name at the project's root, naming the variable",
    (folder) => {
      expect(() => throwawayDistDir({ [FOLDER]: folder })).toThrow(REFUSED);
    },
  );
});

describe('checkDeployedEnv', () => {
  const HOST_MISSING = `- ${PRODUCTION_HOST} must be set: Vercel sets it on production and preview builds.`;
  /** What a Vercel build needs, all well formed. */
  const deployed = {
    [PASS_KEY]: keyText,
    [CONVEX_URL]: 'https://happy-animal-123.convex.cloud',
    [PRODUCTION_HOST]: 'split.detweiler.me',
  };

  it.each(['production', 'preview'])(
    "fails a Vercel %s build with no production host, so the home page can't show localhost",
    (deployment) => {
      expect(() => {
        checkDeployedEnv({ ...deployed, VERCEL_ENV: deployment, [PRODUCTION_HOST]: '' });
      }).toThrow(
        new Error(
          `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n${HOST_MISSING}`,
        ),
      );
    },
  );

  it.each(['production', 'preview'])(
    'fails a Vercel %s build with no key to sign room passes with, since no phone could open a room',
    (deployment) => {
      expect(() => {
        checkDeployedEnv({ ...deployed, VERCEL_ENV: deployment, [PASS_KEY]: undefined });
      }).toThrow(
        new Error(
          `A Vercel "${deployment}" build needs its environment. Some environment variables are malformed:\n${PASS_KEY_MALFORMED}`,
        ),
      );
    },
  );

  it.each([undefined, '', '  ', 'ws://a', 'happy-animal-123.convex.cloud'])(
    "fails a Vercel build whose Convex deployment, %j, is missing or isn't an http:// or https:// URL",
    (url) => {
      expect(() => {
        checkDeployedEnv({ ...deployed, VERCEL_ENV: 'production', [CONVEX_URL]: url });
      }).toThrow(
        new Error(
          `A Vercel "production" build needs its environment. Some environment variables are malformed:\n${CONVEX_URL_MALFORMED}`,
        ),
      );
    },
  );

  it('names a missing key, a missing Convex deployment and a missing production host in one error', () => {
    expect(() => {
      checkDeployedEnv({ VERCEL_ENV: 'production' });
    }).toThrow(
      new Error(
        'A Vercel "production" build needs its environment. Some environment variables are malformed:\n' +
          `${PASS_KEY_MALFORMED}\n${CONVEX_URL_MALFORMED}\n${HOST_MISSING}`,
      ),
    );
  });

  it('keeps the error naming each variable as its cause', () => {
    expect(() => {
      checkDeployedEnv({ ...deployed, VERCEL_ENV: 'production', [PRODUCTION_HOST]: undefined });
    }).toThrow(
      expect.objectContaining({
        cause: new Error(`Some environment variables are malformed:\n${HOST_MISSING}`),
      }),
    );
  });

  it("never shows the key's value in its error", () => {
    const message = messageOf(() => {
      checkDeployedEnv({
        ...deployed,
        VERCEL_ENV: 'production',
        [PASS_KEY]: JSON.stringify({ ...key, crv: 'P-384' }),
      });
    });

    expect(message).toContain(PASS_KEY);
    expect(message).not.toContain('the-secret-d');
  });

  it('refuses a Vercel build that turns the tap guard off', () => {
    expect(() => {
      checkDeployedEnv({ ...deployed, VERCEL_ENV: 'preview', [TAP_GUARD]: 'off' });
    }).toThrow(
      new Error(
        'A Vercel "preview" build needs its environment. Some environment variables are malformed:\n' +
          `- ${TAP_GUARD} must not be off: only the end-to-end tests turn the tap guard off.`,
      ),
    );
  });

  it.each(['production', 'preview'])(
    'passes a Vercel %s build with a key, a Convex deployment and a production host',
    (deployment) => {
      expect(() => {
        checkDeployedEnv({ ...deployed, VERCEL_ENV: deployment });
      }).not.toThrow();
    },
  );

  it.each([undefined, 'development'])(
    "skips a build that isn't a Vercel deploy (VERCEL_ENV %s), with no key, deployment or host, as in CI",
    (deployment) => {
      expect(() => {
        checkDeployedEnv({ VERCEL_ENV: deployment });
      }).not.toThrow();
    },
  );
});
