#!/bin/sh
# Prepares a Docker Sandbox: the dependencies and headless Chromium, then Liveblocks' dev server
# image, which the end-to-end and service tests and `npm run liveblocks` run, then the Convex
# backend the service tests run, so a run never downloads either.
set -eu

sh "$(dirname "$0")/prepare-dependencies.sh"

image=$(node --input-type=module -e \
  "console.log((await import('./test-environment/liveblocksDevServer.ts')).LIVEBLOCKS_DEV_SERVER_IMAGE)")
if docker image inspect "$image" > /dev/null 2>&1; then
  echo "Liveblocks' dev server image is already pulled."
elif docker pull --quiet "$image" > /dev/null; then
  echo "Liveblocks' dev server image pulled."
else
  echo "ERROR: could not pull Liveblocks' dev server image." >&2
  exit 1
fi

node test-environment/prepareConvexBackend.ts
