// Downloads the Convex backend the tests and `npm run dev` run, unless it's already here:
// `node test-environment/prepareConvexBackend.ts`. scripts/prepare-sandbox.sh and CI run it. It
// needs `curl`, which follows the sandbox's proxy. CI's container has no `unzip`.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import {
  convexBackendArchive,
  convexBackendFolder,
  convexBackendProgram,
} from './convexBackend.ts';

/**
 * The contents of the one file in a zip archive, by its directory, whose place the archive's last
 * 22 bytes give: https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT, 4.3.
 */
function onlyFileIn(zip: Readonly<Buffer>): Buffer {
  const end = zip.length - 22;
  if (zip.readUInt32LE(end) !== 0x06054b50 || zip.readUInt16LE(end + 10) !== 1) {
    throw new Error("The Convex backend's archive doesn't hold exactly one file.");
  }
  const entry = zip.readUInt32LE(end + 16);
  const method = zip.readUInt16LE(entry + 10);
  if (method !== 8)
    throw new Error(`The archive is compressed by method ${String(method)}, not 8.`);
  const size = zip.readUInt32LE(entry + 20);
  const file = zip.readUInt32LE(entry + 42);
  const start = file + 30 + zip.readUInt16LE(file + 26) + zip.readUInt16LE(file + 28);
  return inflateRawSync(zip.subarray(start, start + size));
}

function download() {
  const { url, sha256 } = convexBackendArchive(`${process.platform}-${process.arch}`);
  mkdirSync(dirname(convexBackendFolder), { recursive: true });
  // Unpacked beside its final place, then moved there whole, so a stopped download leaves nothing
  // that looks finished.
  const partial = mkdtempSync(`${convexBackendFolder}-`);
  try {
    const archive = join(partial, 'backend.zip');
    execFileSync('curl', ['-fsSL', '--retry', '3', '-o', archive, url], { stdio: 'inherit' });
    const bytes = readFileSync(archive);
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== sha256) {
      throw new Error(`The Convex backend's SHA-256 is "${actual}", not "${sha256}".`);
    }
    writeFileSync(join(partial, basename(convexBackendProgram)), onlyFileIn(bytes), {
      mode: 0o755,
    });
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
