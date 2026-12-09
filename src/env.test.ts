import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  checkDeployedEnv,
  mcpServerUrl,
  parseMcpServerUrl,
  parsePublicEnv,
  parseServerEnv,
  serverEnv,
} from './env';

const BASE_URL = 'NEXT_PUBLIC_LIVEBLOCKS_BASE_URL';
const SECRET = 'LIVEBLOCKS_SECRET_KEY';

describe('parsePublicEnv', () => {
  it("uses Liveblocks' own servers when no variable is set", () => {
    expect(parsePublicEnv({})).toStrictEqual({ liveblocksBaseUrl: null });
  });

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
});

describe('parseServerEnv', () => {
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

  it('names each malformed variable', () => {
    expect(() => parseServerEnv({ [SECRET]: 'pk_prod_abc123', [BASE_URL]: 'ws://a' })).toThrow(
      new Error(
        'Some environment variables are malformed:\n' +
          `- ${SECRET} must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page.\n` +
          `- ${BASE_URL} must be an http:// or https:// URL, such as http://localhost:1153, or be left unset for Liveblocks' own servers.`,
      ),
    );
  });
});

const PRODUCTION_HOST = 'VERCEL_PROJECT_PRODUCTION_URL';

describe('parseMcpServerUrl', () => {
  it.each([{}, { [PRODUCTION_HOST]: '' }, { [PRODUCTION_HOST]: '  ' }])(
    "gives the local server's address when Vercel sets no host: %j",
    (variables) => {
      expect(parseMcpServerUrl(variables)).toBe('http://localhost:3000/api/mcp');
    },
  );

  it.each([
    ['split.detweiler.me', 'https://split.detweiler.me/api/mcp'],
    [' split-abc.vercel.app\n', 'https://split-abc.vercel.app/api/mcp'],
  ])("gives the address on production's host %j: %j", (host, address) => {
    expect(parseMcpServerUrl({ [PRODUCTION_HOST]: host })).toBe(address);
  });

  it.each(['https://split.detweiler.me', 'split.detweiler.me/api', 'split detweiler.me'])(
    'refuses a host, %j, that holds more than a host, naming the variable and its form',
    (host) => {
      expect(() => parseMcpServerUrl({ [PRODUCTION_HOST]: host })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${PRODUCTION_HOST} must be a host with no protocol, such as split.detweiler.me, as Vercel sets it, or be left unset for a local build.`,
        ),
      );
    },
  );
});

describe('mcpServerUrl', () => {
  it('reads the production host Vercel sets', () => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    vi.stubEnv(PRODUCTION_HOST, 'split.detweiler.me');
    expect(mcpServerUrl()).toBe('https://split.detweiler.me/api/mcp');
  });

  it("gives the local server's address when Vercel sets no host", () => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    vi.stubEnv(PRODUCTION_HOST, undefined);
    expect(mcpServerUrl()).toBe('http://localhost:3000/api/mcp');
  });
});

describe('checkDeployedEnv', () => {
  const HOST_MISSING = `- ${PRODUCTION_HOST} must be set: Vercel sets it on production and preview builds, when the project's settings expose its system environment variables.`;

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(['production', 'preview'])(
    "fails a Vercel %s build with no production host, so the home page can't show localhost",
    (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      vi.stubEnv(SECRET, 'sk_prod_abc123');
      vi.stubEnv(PRODUCTION_HOST, '');
      expect(() => {
        checkDeployedEnv();
      }).toThrow(
        new Error(
          `A Vercel ${deployment} build needs its environment. Some environment variables are malformed:\n${HOST_MISSING}`,
        ),
      );
    },
  );

  it('names both a missing secret key and a missing production host in one error', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv(SECRET, undefined);
    vi.stubEnv(PRODUCTION_HOST, undefined);
    expect(() => {
      checkDeployedEnv();
    }).toThrow(
      new Error(
        'A Vercel production build needs its environment. Some environment variables are malformed:\n' +
          `- ${SECRET} must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page.\n` +
          HOST_MISSING,
      ),
    );
  });

  it('keeps the error naming each variable as its cause', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv(SECRET, 'sk_prod_abc123');
    vi.stubEnv(PRODUCTION_HOST, undefined);
    expect(() => {
      checkDeployedEnv();
    }).toThrow(
      expect.objectContaining({
        cause: new Error(`Some environment variables are malformed:\n${HOST_MISSING}`),
      }),
    );
  });

  it('passes a Vercel build with a secret key and a production host', () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv(SECRET, 'sk_prod_abc123');
    vi.stubEnv(PRODUCTION_HOST, 'split.detweiler.me');
    expect(() => {
      checkDeployedEnv();
    }).not.toThrow();
  });

  it.each([undefined, 'development'])(
    "skips a build that isn't a Vercel deploy (VERCEL_ENV %s), with no secret or host, as in CI",
    (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      vi.stubEnv(SECRET, undefined);
      vi.stubEnv(PRODUCTION_HOST, undefined);
      expect(() => {
        checkDeployedEnv();
      }).not.toThrow();
    },
  );
});

describe('serverEnv', () => {
  it("reads the server's variables from the environment when it's called", () => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    vi.stubEnv(SECRET, ' sk_localdev ');
    vi.stubEnv(BASE_URL, 'http://localhost:1153');
    expect(serverEnv()).toStrictEqual({
      liveblocksSecretKey: 'sk_localdev',
      liveblocksBaseUrl: 'http://localhost:1153',
    });
  });
});
