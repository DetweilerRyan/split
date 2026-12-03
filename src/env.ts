// The environment, checked: `publicEnv`, which the browser's sync providers read, and
// `serverEnv()`, which only the server reads. next.config.ts imports this module, so a malformed
// public value fails `next build`, as the owner chose for #183. Next inlines each `NEXT_PUBLIC_`
// value into the browser's bundle only where it's read as `process.env.NAME`, so each is read that
// way below, and nowhere else. A server variable has no `NEXT_PUBLIC_` prefix, so it never reaches
// the browser.
import { z } from 'zod';

/** The public y-webrtc signalling servers, which the app uses when none are configured. */
export const PUBLIC_SIGNALING_URLS = [
  'wss://signaling.yjs.dev',
  'wss://y-webrtc-eu.fly.dev',
] as const;

/** A setting's text, trimmed; blank, or not set, reads as `''`. */
const settingText = z
  .string()
  .optional()
  .transform((text) => text?.trim() ?? '');

/**
 * A Liveblocks public key, such as `pk_prod_…` or `pk_dev_…`: `pk_` and the rest, with no space.
 * Liveblocks only checks the `pk_` prefix; this also refuses `pk_` alone. `null` when it's not set.
 */
const liveblocksPublicKeySchema = settingText
  .pipe(
    z.union([
      z.literal(''),
      z.string().regex(/^pk_\S+$/, {
        error: 'must be a Liveblocks public key, such as pk_prod_…, or be left unset for WebRTC',
      }),
    ]),
  )
  .transform((key) => (key === '' ? null : key));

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

/** A y-webrtc signalling server: a `wss://` URL, or a `ws://` one to this machine. */
const signalingUrlSchema = z.string().refine(isSignalingUrl, { error: signalingUrlError });

/**
 * The hosts a `ws://` signalling server may have. A browser refuses `ws://` to any other host from
 * an HTTPS page, so the app couldn't sync; a local server, as the end-to-end tests run, is exempt.
 */
const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whether `text` is a `wss://` URL with a host, or a `ws://` one to this machine. */
function isSignalingUrl(text: string): boolean {
  if (!/^wss?:\/\/[^/?#]/.test(text) || !URL.canParse(text)) return false;
  return text.startsWith('wss://') || LOCAL_HOSTS.has(new URL(text).hostname);
}

function signalingUrlError(issue: { readonly input?: unknown }): string {
  return `lists ${JSON.stringify(issue.input)}, which isn't a wss:// URL, or a ws:// one to localhost. List wss:// URLs, separated by commas, or leave it unset for the public servers`;
}

/**
 * The signalling servers: a comma-separated list, each entry trimmed and a blank one left out.
 * The public servers when it lists none.
 */
const signalingUrlsSchema = settingText
  .transform((text) =>
    text
      .split(',')
      .map((url) => url.trim())
      .filter((url) => url !== ''),
  )
  .pipe(z.array(signalingUrlSchema))
  .transform((urls): readonly string[] => (urls.length > 0 ? urls : PUBLIC_SIGNALING_URLS));

/** The public environment, keyed by each variable's name, so an error names the variable. */
const publicEnvSchema = z
  .object({
    NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY: liveblocksPublicKeySchema,
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocksBaseUrlSchema,
    NEXT_PUBLIC_WEBRTC_SIGNALING_URLS: signalingUrlsSchema,
  })
  .transform((variables) => ({
    liveblocksPublicKey: variables.NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY,
    liveblocksBaseUrl: variables.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
    signalingUrls: variables.NEXT_PUBLIC_WEBRTC_SIGNALING_URLS,
  }))
  .readonly();

/**
 * The public environment, checked: the Liveblocks key, or `null` for WebRTC; the Liveblocks server,
 * or `null` for Liveblocks' own; and the signalling servers.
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

/** The server's environment, keyed by each variable's name, so an error names the variable. */
const serverEnvSchema = z
  .object({
    LIVEBLOCKS_SECRET_KEY: liveblocksSecretKeySchema,
    NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocksBaseUrlSchema,
  })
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

/** The public environment, checked when this module loads. */
export const publicEnv: PublicEnv = parsePublicEnv({
  NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY: process.env.NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY,
  NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
  NEXT_PUBLIC_WEBRTC_SIGNALING_URLS: process.env.NEXT_PUBLIC_WEBRTC_SIGNALING_URLS,
});
