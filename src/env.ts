// The environment's parsers: `parsePublicEnv`, for what the browser reads, `serverEnv`, for what
// only the server reads, `mcpServerUrl`, which the home page renders on the server, and
// `checkDeployedEnv` and `throwawayDistDir`, which next.config.ts runs. Each takes the variables
// and reads no global, since only a composition root names one (#299). A root Next bundles, server or browser,
// names each `NEXT_PUBLIC_` variable in full, as `process.env.NAME`, the only form Next inlines at
// build time, so both read the same value. next.config.ts, which Next doesn't bundle, passes
// `process.env`. A server variable has no `NEXT_PUBLIC_` prefix, so it never reaches the browser.

import { z } from 'zod';

/** The environment's variables, by name, as `process.env` holds them. */
export type EnvVariables = Readonly<Record<string, string | undefined>>;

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

/**
 * Whether the app guards taps on controls that just appeared or moved, as
 * src/components/ui/tapGuard.readme.md says: `on`, unless a build sets it `off`, as only the
 * end-to-end tests' build does (docs/engineering/testing/end-to-end-testing.md).
 */
const tapGuardSchema = settingText
  .pipe(z.enum(['', 'on', 'off'], { error: 'must be on or off, or be left unset for on' }))
  .transform((setting) => (setting === 'off' ? 'off' : 'on'));

/** What an error says the data service's URL must be, after the variable's name. */
const DATA_SERVICE_URL_FORM =
  "must be the data service's URL, such as https://<name>.convex.cloud. `npm run data-service` sets it on this machine, and the deploy step sets it on Vercel";

/**
 * Where the browser and the server reach the data service: an `http://` or `https://`
 * URL, such as `https://<name>.convex.cloud`, or `http://127.0.0.1:3210` on this machine.
 * Required: no room opens without it.
 */
const dataServiceUrlSchema = settingText.pipe(
  z.url({ protocol: /^https?$/, error: DATA_SERVICE_URL_FORM }),
);

/** The data service's URL, keyed by its variable's name, so an error names the variable. */
const dataServiceEnvSchema = z.object({ NEXT_PUBLIC_CONVEX_URL: dataServiceUrlSchema });

/**
 * The data service's URL, checked. The browser's root and the server's each name the variable
 * in full, as `process.env.NEXT_PUBLIC_CONVEX_URL`, so both read the value the build inlined.
 */
export function dataServiceUrl(variables: EnvVariables): string {
  const result = dataServiceEnvSchema.safeParse(variables);
  if (result.success) return result.data.NEXT_PUBLIC_CONVEX_URL;
  throw malformed(result.error.issues);
}

/** The public environment, keyed by each variable's name, so an error names the variable. */
const publicEnvSchema = z
  .object({
    // Checked when it's set, so a build with a malformed one fails. `dataServiceUrl` reads it.
    NEXT_PUBLIC_CONVEX_URL: z.union([settingText.pipe(z.literal('')), dataServiceUrlSchema], {
      error: DATA_SERVICE_URL_FORM,
    }),
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocksBaseUrlSchema,
    NEXT_PUBLIC_TAP_GUARD: tapGuardSchema,
  })
  .transform((variables) => ({
    liveblocksBaseUrl: variables.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
    tapGuard: variables.NEXT_PUBLIC_TAP_GUARD,
  }))
  .readonly();

/**
 * The public environment, checked: the Liveblocks server, or `null` for Liveblocks' own, and
 * whether the tap guard is on.
 */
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

/** Each server variable's schema, by its name, shared by the server's and a deploy's checks. */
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
 * What a Vercel production or preview build needs: the data service's URL, and production's
 * host, so the home page can't show the local server's address on a deploy. Vercel sets the host
 * itself.
 */
const deployedEnvSchema = z.object({
  NEXT_PUBLIC_CONVEX_URL: dataServiceUrlSchema,
  VERCEL_PROJECT_PRODUCTION_URL: productionHostSchema.refine((host) => host !== '', {
    error: 'must be set: Vercel sets it on production and preview builds',
  }),
  // Only the end-to-end tests' build turns the tap guard off; a deploy never does.
  NEXT_PUBLIC_TAP_GUARD: tapGuardSchema.refine((setting) => setting === 'on', {
    error: 'must not be off: only the end-to-end tests turn the tap guard off',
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

/**
 * A folder for one run of Next to build into instead of `.next`, from `THROWAWAY_DIST_DIR`: a
 * folder at the project's root named `.next-entry-imports-` and more, such as
 * `.next-entry-imports-a1b2c3`, or `null` when it's unset or blank. The entry imports check sets
 * it, so its analysis never shares `.next` (#315). Next empties the folder it builds into, so only
 * the check's own prefix, which git ignores, is accepted, as the owner chose on #318.
 */
const throwawayDistDirSchema = z
  .object({
    THROWAWAY_DIST_DIR: settingText.pipe(
      z.union([
        z.literal(''),
        z.string().regex(/^\.next-entry-imports-[\w-]+$/, {
          error:
            "must name a folder at the project's root that starts with .next-entry-imports-, such as .next-entry-imports-a1b2c3, since Next empties it, or be left unset to build into .next",
        }),
      ]),
    ),
  })
  .transform(({ THROWAWAY_DIST_DIR: folder }) => (folder === '' ? null : folder));

/** The error for a failed parse: each variable that's missing or malformed, and its form. */
function malformed(issues: readonly z.core.$ZodIssue[]): Error {
  const problems = issues.map((issue) => `- ${String(issue.path[0])} ${issue.message}.`);
  return new Error(`Some environment variables are malformed:\n${problems.join('\n')}`);
}

/**
 * `variables` checked as the public environment, or an error naming each variable that's
 * malformed and the form it takes. Unset and blank variables take their defaults.
 */
export function parsePublicEnv(variables: EnvVariables): PublicEnv {
  const result = publicEnvSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * `variables` checked as the server's environment, or an error naming each variable that's
 * missing or malformed and the form it takes. An unset or blank base URL means Liveblocks' own.
 * A route calls it when it first needs the environment, not when its module loads, since the
 * browser loads this module too, and `next build` runs without the secret.
 */
export function serverEnv(variables: EnvVariables): ServerEnv {
  const result = serverEnvSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * `variables` checked for the MCP server's address: `https://<host>/api/mcp` on production's host,
 * or the local server's when it's unset or blank. An error names a malformed host. The home page
 * renders it at build time, so it stays static. It's a parser of its own, not a field of
 * `serverEnv`'s, since that needs the Liveblocks secret, and `next build` runs without it in CI and
 * locally.
 */
export function mcpServerUrl(variables: EnvVariables): string {
  const result = mcpServerUrlSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * `variables` checked for a throwaway build folder: the folder's name, or `null` to build into
 * `.next`. An error names a value that isn't a folder at the project's root starting with
 * `.next-entry-imports-`.
 * next.config.ts calls this; the browser never does.
 */
export function throwawayDistDir(variables: EnvVariables): string | null {
  const result = throwawayDistDirSchema.safeParse(variables);
  if (result.success) return result.data;
  throw malformed(result.error.issues);
}

/**
 * On a Vercel production or preview build, which `variables`' `VERCEL_ENV` names, checks the
 * server's environment too, so a deploy that couldn't open rooms fails its build, as the owner
 * chose on #243. It checks production's host as well, so the home page can't show the local
 * server's address, as the owner chose on #283, and that the tap guard is on. CI and local builds have no `VERCEL_ENV`, no secret
 * and no host, so they skip it. next.config.ts calls this; the browser never does.
 */
export function checkDeployedEnv(variables: EnvVariables): void {
  const deployment = variables.VERCEL_ENV;
  if (deployment !== 'production' && deployment !== 'preview') return;
  const result = deployedEnvSchema.safeParse(variables);
  if (result.success) return;
  const reason = malformed(result.error.issues);
  throw new Error(`A Vercel "${deployment}" build needs its environment. ${reason.message}`, {
    cause: reason,
  });
}
