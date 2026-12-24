#!/bin/sh
# Prepares a Docker Sandbox: the dependencies and headless Chromium, then stress-ng, the load
# beside which `npm run test:flaky` measures a test file, then Liveblocks' dev server image, which
# the service tests and `npm run liveblocks` run, then the program that runs the data service
# here, which the end-to-end tests, `npm run data-service` and `npm run data-service:codegen` run, so
# a run never downloads either.
set -eu

sh "$(dirname "$0")/prepare-dependencies.sh"

if command -v stress-ng > /dev/null; then
  echo "stress-ng is already installed."
else
  # prepare-dependencies.sh says what this configuration does.
  apt_config=$(cd "$(dirname "$0")" && pwd)/apt.conf
  # A network that doesn't answer gets 10 s a connection, since setup goes on without stress-ng.
  quick='-o Acquire::http::Timeout=10 -o Acquire::https::Timeout=10'
  # Word splitting is wanted: $quick is a list of options.
  if sudo -n env APT_CONFIG="$apt_config" apt-get update -qq $quick &&
    sudo -n env APT_CONFIG="$apt_config" apt-get install -y --no-install-recommends $quick stress-ng; then
    echo "stress-ng installed."
  else
    # Not fatal: only `npm run test:flaky`'s loaded runs need it, and that says so when it's missing.
    echo "WARNING: could not install stress-ng." >&2
  fi
fi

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

# The data service is Convex's own backend, which Convex's CLI downloads the first time it runs
# one. So it runs one here, once, which also deploys convex/ to it and writes its address to
# .env.local. TZ is unset, since the backend won't start with it.
if cli_said=$(env -u TZ CONVEX_AGENT_MODE=anonymous npx --no-install convex dev --once --codegen disable 2>&1); then
  echo "The data service is ready."
else
  echo "$cli_said" >&2
  echo "ERROR: could not run the data service." >&2
  exit 1
fi
