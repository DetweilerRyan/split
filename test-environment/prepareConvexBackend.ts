// Downloads the Convex backend the service tests run, unless it's already here:
// `node test-environment/prepareConvexBackend.ts`. scripts/prepare-sandbox.sh and CI run it. It
// needs `curl`, which follows the sandbox's proxy, and `unzip`.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  convexBackendArchive,
  convexBackendFolder,
  convexBackendProgram,
} from './convexBackend.ts';

function download() {
  const { url, sha256 } = convexBackendArchive(`${process.platform}-${process.arch}`);
  mkdirSync(dirname(convexBackendFolder), { recursive: true });
  // Unpacked beside its final place, then moved there whole, so a stopped download leaves nothing
  // that looks finished.
  const partial = mkdtempSync(`${convexBackendFolder}-`);
  try {
    const archive = join(partial, 'backend.zip');
    execFileSync('curl', ['-fsSL', '--retry', '3', '-o', archive, url], { stdio: 'inherit' });
    const actual = createHash('sha256').update(readFileSync(archive)).digest('hex');
    if (actual !== sha256) {
      throw new Error(`The Convex backend's SHA-256 is "${actual}", not "${sha256}".`);
    }
    execFileSync('unzip', ['-q', archive, '-d', partial], { stdio: 'inherit' });
    rmSync(archive);
    renameSync(partial, convexBackendFolder);
  } finally {
    rmSync(partial, { recursive: true, force: true });
  }
}

if (existsSync(convexBackendProgram)) {
  console.log("Convex's backend is already downloaded.");
} else {
  download();
  console.log("Convex's backend downloaded.");
}
