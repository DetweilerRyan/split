import { describe, expect, it } from 'vitest';
import { checkDeployedEnv, mcpServerUrl, parsePublicEnv, serverEnv, throwawayDistDir } from './env';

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

describe('serverEnv', () => {
  it.each([
    ['sk_prod_abc123', 'sk_prod_abc123'],
    ['sk_localdev', 'sk_localdev'],
    ['  sk_dev_abc123\n', 'sk_dev_abc123'],
  ])("reads the secret key %j as %j, with Liveblocks' own servers by default", (key, read) => {
    expect(serverEnv({ [SECRET]: key })).toStrictEqual({
      liveblocksSecretKey: read,
      liveblocksBaseUrl: null,
    });
  });

  it('reads the base URL the browser reads', () => {
    expect(
      serverEnv({ [SECRET]: 'sk_localdev', [BASE_URL]: 'http://localhost:1153' }),
    ).toStrictEqual({
      liveblocksSecretKey: 'sk_localdev',
      liveblocksBaseUrl: 'http://localhost:1153',
    });
  });

  it.each([undefined, '', '  ', 'pk_prod_abc123', 'sk_', 'sk_prod abc'])(
    "refuses a secret key, %j, that's missing or isn't a Liveblocks secret key, naming the variable",
    (key) => {
      expect(() => serverEnv({ [SECRET]: key })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${SECRET} must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page.`,
        ),
      );
    },
  );

  it('names each malformed variable', () => {
    expect(() => serverEnv({ [SECRET]: 'pk_prod_abc123', [BASE_URL]: 'ws://a' })).toThrow(
      new Error(
        'Some environment variables are malformed:\n' +
          `- ${SECRET} must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page.\n` +
          `- ${BASE_URL} must be an http:// or https:// URL, such as http://localhost:1153, or be left unset for Liveblocks' own servers.`,
      ),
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
    [' build_2\n', 'build_2'],
  ])('gives the folder %j as %j', (folder, name) => {
    expect(throwawayDistDir({ [FOLDER]: folder })).toBe(name);
  });

  it.each(['..', '.', '../outside', 'a/b', '/tmp/build', 'C:\\build', 'a b'])(
    "refuses %j, which isn't a folder's name at the project's root, naming the variable",
    (folder) => {
      expect(() => throwawayDistDir({ [FOLDER]: folder })).toThrow(
        new Error(
          'Some environment variables are malformed:\n' +
            `- ${FOLDER} must be a folder's name at the project's root, such as .next-entry-imports-a1b2c3, or be left unset to build into .next.`,
        ),
      );
    },
  );
});

describe('checkDeployedEnv', () => {
  const HOST_MISSING = `- ${PRODUCTION_HOST} must be set: Vercel sets it on production and preview builds.`;

  it.each(['production', 'preview'])(
    "fails a Vercel %s build with no production host, so the home page can't show localhost",
    (deployment) => {
      expect(() => {
        checkDeployedEnv({
          VERCEL_ENV: deployment,
          [SECRET]: 'sk_prod_abc123',
          [PRODUCTION_HOST]: '',
        });
      }).toThrow(
        new Error(
          `A Vercel ${deployment} build needs its environment. Some environment variables are malformed:\n${HOST_MISSING}`,
        ),
      );
    },
  );

  it('names both a missing secret key and a missing production host in one error', () => {
    expect(() => {
      checkDeployedEnv({ VERCEL_ENV: 'production' });
    }).toThrow(
      new Error(
        'A Vercel production build needs its environment. Some environment variables are malformed:\n' +
          `- ${SECRET} must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page.\n` +
          HOST_MISSING,
      ),
    );
  });

  it('keeps the error naming each variable as its cause', () => {
    expect(() => {
      checkDeployedEnv({ VERCEL_ENV: 'production', [SECRET]: 'sk_prod_abc123' });
    }).toThrow(
      expect.objectContaining({
        cause: new Error(`Some environment variables are malformed:\n${HOST_MISSING}`),
      }),
    );
  });

  it('checks the base URL the browser reads too', () => {
    expect(() => {
      checkDeployedEnv({
        VERCEL_ENV: 'production',
        [SECRET]: 'sk_prod_abc123',
        [BASE_URL]: 'ws://a',
        [PRODUCTION_HOST]: 'split.detweiler.me',
      });
    }).toThrow(`- ${BASE_URL} must be an http:// or https:// URL`);
  });

  it('passes a Vercel build with a secret key and a production host', () => {
    expect(() => {
      checkDeployedEnv({
        VERCEL_ENV: 'preview',
        [SECRET]: 'sk_prod_abc123',
        [PRODUCTION_HOST]: 'split.detweiler.me',
      });
    }).not.toThrow();
  });

  it.each([undefined, 'development'])(
    "skips a build that isn't a Vercel deploy (VERCEL_ENV %s), with no secret or host, as in CI",
    (deployment) => {
      expect(() => {
        checkDeployedEnv({ VERCEL_ENV: deployment });
      }).not.toThrow();
    },
  );
});
