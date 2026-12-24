// The Convex backend the tests and local development use, so a run never reaches Convex itself.
// It's a program, not a Docker image: Convex's image can't be pulled without an account.
// prepareConvexBackend.ts downloads it, and startConvexBackend.ts starts it.
// docs/engineering/dependency-direction.md names who may import this.

import { homedir } from 'node:os';
import { join } from 'node:path';

/** The release of https://github.com/get-convex/convex-backend to use. */
const CONVEX_BACKEND_RELEASE = 'precompiled-2026-11-30-e48d3c8';

/** Each platform's archive in that release, and its SHA-256, which GitHub gives beside it. */
const ARCHIVES: Readonly<Record<string, { readonly target: string; readonly sha256: string }>> = {
  'linux-x64': {
    target: 'x86_64-unknown-linux-gnu',
    sha256: 'ebae14bd0ab6a8086f12df77c47a9e66c2e4ab04470c77bc08aa97254a80d24c',
  },
  'linux-arm64': {
    target: 'aarch64-unknown-linux-gnu',
    sha256: '37b7f23aa3b79223e52f30034659b311132c9f48f2d4427725574ef0f95aa0f9',
  },
  'darwin-arm64': {
    target: 'aarch64-apple-darwin',
    sha256: '5a6f6d23d8d48b513ce416fdfec18aaea4e249395ef6bc3608c116101ea1252e',
  },
};

/** The port local development's backend listens on, which is Convex's own default. */
export const CONVEX_DEV_PORT = 3210;

/**
 * The port the end-to-end tests' backend listens on: another than local development's, so a
 * backend `npm run dev` left running never blocks a run, nor is mistaken for the tests' own.
 */
export const CONVEX_E2E_PORT = 3211;

/** The folder the backend is kept in, which every checkout on this machine shares. */
export const convexBackendFolder: string = join(
  homedir(),
  '.cache/splitsmart/convex-backend',
  CONVEX_BACKEND_RELEASE,
);

/** The backend's program, once prepareConvexBackend.ts has downloaded it. */
export const convexBackendProgram: string = join(convexBackendFolder, 'convex-local-backend');

/** Where to download the backend for `platform`, such as `linux-x64`, and its archive's SHA-256. */
export function convexBackendArchive(platform: string): {
  readonly url: string;
  readonly sha256: string;
} {
  const archive = ARCHIVES[platform];
  if (archive === undefined) throw new Error(`No Convex backend is set for "${platform}".`);
  const file = `convex-local-backend-${archive.target}.zip`;
  return {
    url: `https://github.com/get-convex/convex-backend/releases/download/${CONVEX_BACKEND_RELEASE}/${file}`,
    sha256: archive.sha256,
  };
}
