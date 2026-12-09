// The environment, checked: `publicEnv`, which the browser's sync provider reads, `serverEnv()`,
// which only the server reads, and `mcpServerUrl()`, which next.config.ts builds into the home
// page. next.config.ts imports this module, so a malformed public value fails `next build`, as the
// owner chose for #183. Next inlines each `NEXT_PUBLIC_`
// value into the browser's bundle only where it's read as `process.env.NAME`, so each is read that
// way below, and nowhere else. A server variable has no `NEXT_PUBLIC_` prefix, so it never reaches
// the browser.
import { z } from 'zod';

/** A setting's text, trimmed; blank, or not set, reads as `''`. */
const settingText = z
  .string()
  .optional()
  .transform((text) => text?.trim() ?? '');

/**
 * The Liveblocks server the browser connects to: an `http://` or `https://` URL, such as the local
 * dev server's `http://localhost:1153`. `null` when it's not set, for Liveblocks' own servers.
 */
const liveblocksBaseUrlSchema = settingText
  .pipe(
    z.union([
      z.literal(''),
      z.url({
        protocol: /^https?$/,
        error:
          "must be an http:// or https:// URL, such as http://localhost:1153, or be left unset for Liveblocks' own servers",
      }),
    ]),
  )
  .transform((url) => (url === '' ? null : url));

/** The public environment, keyed by each variable's name, so an error names the variable. */
const publicEnvSchema = z
  .object({
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocksBaseUrlSchema,
  })
  .transform((variables) => ({
    liveblocksBaseUrl: variables.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
  }))
  .readonly();

/** The public environment, checked: the Liveblocks server, or `null` for Liveblocks' own. */
export type PublicEnv = z.output<typeof publicEnvSchema>;

/**
 * A Liveblocks secret key, such as `sk_prod_…` or the dev server's `sk_localdev`: `sk_` and the
 * rest, with no space. Required: the server can't create a room without it.
 */
const liveblocksSecretKeySchema = settingText.pipe(
  z.string().regex(/^sk_\S+$/, {
    error:
      "must be a Liveblocks secret key, such as sk_prod_…, from the Liveblocks project's API keys page",
  }),
);

/** The server's environment, keyed by each variable's name, so an error names the variable. */
const serverVariables = {
  LIVEBLOCKS_SECRET_KEY: liveblocksSecretKeySchema,
  NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocksBaseUrlSchema,
};

/** The server's environment, keyed by each variable's name, so an error names the variable. */
const serverEnvSchema = z
  .object(serverVariables)
  .transform((variables) => ({
    liveblocksSecretKey: variables.LIVEBLOCKS_SECRET_KEY,
    liveblocksBaseUrl: variables.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
  }))
  .readonly();

/**
 * The server's environment, checked: the Liveblocks secret key, and the Liveblocks server, or
 * `null` for Liveblocks' own. The server reaches the same Liveblocks server the browser does.
 */
export type ServerEnv = z.output<typeof serverEnvSchema>;

/**
 * The production site's host, from Vercel's system variable `VERCEL_PROJECT_PRODUCTION_URL`: a
 * host with no protocol, such as `split.detweiler.me`. Vercel sets it on production and preview
 * builds, to production's domain on both
 * (https://vercel.com/docs/environment-variables/system-environment-variables). Unset or blank, as
 * in local and CI builds, it reads as `''`.
 */
const productionHostSchema = settingText.pipe(
  z.union([
    z.literal(''),
    z.hostname({
      error:
        'must be a host with no protocol, such as split.detweiler.me, as Vercel sets it, or be left unset for a local build',
    }),
  ]),
);

/**
 * What a Vercel production or preview build needs: the server's environment, and production's
 * host, so the home page can't show the local server's address on a deploy. Vercel sets the host
 * itself, unless the project stops exposing its system variables.
 */
const deployedEnvSchema = z.object({
  ...serverVariables,
  VERCEL_PROJECT_PRODUCTION_URL: productionHostSchema.refine((host) => host !== '', {
    error:
      "must be set: Vercel sets it on production and preview builds, when the project's settings expose its system environment variables",
  }),
});

/** The local server's origin, which `next start` and `next dev` serve from by default. */
const LOCAL_ORIGIN = 'http://localhost:3000';

/** The MCP server's address, from the production host, keyed by the variable's name. */
const mcpServerUrlSchema = z
  .object({ VERCEL_PROJECT_PRODUCTION_URL: productionHostSchema })
  .transform(({ VERCEL_PROJECT_PRODUCTION_URL: host }) =>
    host === '' ? `${LOCAL_ORIGIN}/api/mcp` : `https://${host}/api/mcp`,
  );

/** The error for a failed parse: each variable that's missing or malformed, and its form. */
function malformed(issues: readonly z.core.$ZodIssue[]): Error {
  const problems = issues.map((issue) => `- ${String(issue.path[0])} ${issue.message}.`);
  return new Error(`Some environment variables are malformed:\n${problems.join('\n')}`);
}

/**
 * `variables` checked as the public environment, or an error naming each variable that's
 * malformed and the form it takes. Unset and blank variables take their defaults.
 */
export function parsePublicEnv(variables: Readonly<Record<string, string | undefined>>): PublicEnv {
  const result = publicEnvSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * `variables` checked as the server's environment, or an error naming each variable that's
 * missing or malformed and the form it takes. An unset or blank base URL means Liveblocks' own.
 */
export function parseServerEnv(variables: Readonly<Record<string, string | undefined>>): ServerEnv {
  const result = serverEnvSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * The server's environment, checked when it's called, not when this module loads: the browser
 * loads this module too, and `next build` runs without the secret.
 */
export function serverEnv(): ServerEnv {
  return parseServerEnv({
    LIVEBLOCKS_SECRET_KEY: process.env.LIVEBLOCKS_SECRET_KEY,
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
  });
}

/**
 * `variables` checked for the MCP server's address: `https://<host>/api/mcp` on production's host,
 * or the local server's when it's unset or blank. An error names a malformed host.
 */
export function parseMcpServerUrl(variables: Readonly<Record<string, string | undefined>>): string {
  const result = mcpServerUrlSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * The MCP server's address, as the home page shows it. next.config.ts builds it in, so the page
 * stays static. It has an accessor of its own, not a place in `serverEnv()`, since that needs the
 * Liveblocks secret, and `next build` runs without it in CI and locally.
 */
export function mcpServerUrl(): string {
  return parseMcpServerUrl({
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  });
}

/**
 * On a Vercel production or preview build, checks the server's environment too, so a deploy that
 * couldn't open rooms fails its build, as the owner chose on #243. It checks production's host as
 * well, so the home page can't show the local server's address, as the owner chose on #283. CI and
 * local builds have no `VERCEL_ENV`, no secret and no host, so they skip it. next.config.ts calls
 * this; the browser never does.
 */
export function checkDeployedEnv(): void {
  const deployment = process.env.VERCEL_ENV;
  if (deployment !== 'production' && deployment !== 'preview') return;
  const result = deployedEnvSchema.safeParse({
    LIVEBLOCKS_SECRET_KEY: process.env.LIVEBLOCKS_SECRET_KEY,
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  });
  if (result.success) return;
  const reason = malformed(result.error.issues);
  throw new Error(`A Vercel ${deployment} build needs its environment. ${reason.message}`, {
    cause: reason,
  });
}

/** The public environment, checked when this module loads. */
export const publicEnv: PublicEnv = parsePublicEnv({
  NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
});
