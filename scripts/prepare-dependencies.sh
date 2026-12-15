#!/bin/sh
set -eu

if [ ! -f package.json ] || [ ! -f package-lock.json ]; then
  echo "ERROR: Run this script from the SplitSmart repository root." >&2
  exit 1
fi

lock=$(git rev-parse --git-path splitsmart-npm-install.lock)
exec 9>"$lock"
flock -x 9

# Dependencies: skipped while package.json, the lockfile, and the Node and npm versions are
# unchanged since the last install.
node_version=$(node --version)
npm_version=$(npm --version)
fingerprint=$(
  {
    sha256sum package.json package-lock.json
    printf '%s\n%s\n' "$node_version" "$npm_version"
  } | sha256sum | cut -d ' ' -f 1
)
marker=node_modules/.splitsmart-install

if [ -f "$marker" ] && [ "$(cat "$marker")" = "$fingerprint" ]; then
  echo "SplitSmart dependencies are already installed."
else
  echo "Installing SplitSmart dependencies with npm ci..."
  rm -f "$marker"
  npm ci
  printf '%s\n' "$fingerprint" > "$marker"
  echo "SplitSmart dependencies installed."
fi

# Headless Chromium and WebKit for the browser test projects. This runs on every start rather than
# behind the fingerprint above, so a missing or broken browser is always repaired. The playwright
# version pinned in the lockfile decides the builds. When they're already present, Playwright
# downloads and prints nothing.
if ! install_output=$(npx --no-install playwright install --only-shell chromium webkit 2>&1); then
  printf '%s\n' "$install_output"
  echo "ERROR: could not download headless Chromium and WebKit." >&2
  exit 1
fi
if [ -n "$install_output" ]; then
  printf '%s\n' "$install_output"
  echo "Headless Chromium and WebKit installed."
else
  echo "Headless Chromium and WebKit are already installed."
fi

# The sandbox image lacks some of Chromium's system libraries. Install them through
# Playwright, which owns the list, only while ldd reports one missing, so later starts skip
# apt. The download's folder is named for the architecture (linux64 or linux-arm64).
browsers=${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}
shell=$(ls -d "$browsers"/chromium_headless_shell-*/chrome-headless-shell-linux*/chrome-headless-shell 2>/dev/null | sort -V | tail -n 1)
missing_libs() {
  if [ -n "$shell" ]; then ldd "$shell" 2>/dev/null | grep 'not found' || true; fi
}
# Every apt step below runs with this configuration. It forbids removing a package, so a step that
# would remove one fails instead. And it keeps a config file the machine has changed: browsers'
# libraries upgrade some of the image's packages, such as util-linux, whose /etc/pam.d/su the
# sandbox has changed, and dpkg would otherwise ask, with no one to answer, and stop half-configured.
apt_config=$(mktemp)
trap 'rm -f "$apt_config"' EXIT
printf '%s\n' 'APT::Get::Remove "false";' 'Dpkg::Options { "--force-confdef"; "--force-confold"; };' \
  > "$apt_config"
if [ -n "$(missing_libs)" ]; then
  echo "Installing the system libraries headless Chromium needs..."
  # A failure is reported, not fatal: the launch check below says what is still missing.
  if ! sudo -n env APT_CONFIG="$apt_config" npx --no-install playwright install-deps chromium; then
    echo "WARNING: could not install Chromium's system libraries."
  fi
else
  echo "Chromium's system libraries are already installed."
fi

# WebKit's system libraries, the same way. Its headless build is the WPE one, whose programs and
# bundled libraries ldd checks with the bundle's own folder on the library path.
webkit=$(ls -d "$browsers"/webkit-*/minibrowser-wpe 2>/dev/null | sort -V | tail -n 1)
missing_webkit_libs() {
  if [ -n "$webkit" ]; then
    for file in "$webkit"/bin/* "$webkit"/lib/*.so*; do
      LD_LIBRARY_PATH="$webkit/lib" ldd "$file" 2>/dev/null | grep 'not found' || true
    done | sort -u
  fi
}
# The Docker Hardened Image ships builds of its own of cairo, pango and libglvnd that no apt
# source serves, and the libraries WebKit needs depend on the builds the sources serve. So while
# one of these is the image's own build, install the served build of each of them first
# (.sbx-kits/splitsmart/README.meta.md says why). Elsewhere, every installed build is served, and
# this changes nothing.
image_builds='libcairo2 libcairo-gobject2 libpango-1.0-0 libpangoft2-1.0-0 libpangocairo-1.0-0
libglvnd0 libgl1 libglx0 libegl1 libgles2 libopengl0'
served_builds() {
  swap=no
  pins=
  for package in $image_builds; do
    # Only binary packages: madison also lists the source packages' versions, the image's among them.
    served=$(apt-cache madison "$package" 2>/dev/null | grep ' Packages$' | head -n 1 | cut -d '|' -f 2 | tr -d ' ')
    [ -n "$served" ] || continue
    if image_build "$package"; then swap=yes; fi
    pins="$pins $package=$served"
  done
  if [ "$swap" = yes ]; then printf '%s\n' "$pins"; fi
}
# Whether the installed build of a package is the image's own: one that `apt-cache policy` lists
# only from /var/lib/dpkg/status, the record of what's installed, and from no apt source.
image_build() {
  apt-cache policy "$1" 2>/dev/null | awk '
    / \*\*\* / { installed = 1; next }
    installed && /^ {5}[^ ]/ { exit }
    installed && /^ {8}/ { if ($0 ~ /\/var\/lib\/dpkg\/status$/) status = 1; else served = 1 }
    END { exit !(status && !served) }
  '
}
if [ -n "$(missing_webkit_libs)" ]; then
  echo "Installing the system libraries WebKit needs..."
  # The sources' lists first, so the served builds read below are the ones apt will fetch.
  if ! sudo -n env APT_CONFIG="$apt_config" apt-get update -qq; then
    echo "WARNING: could not update apt's lists."
  fi
  pins=$(served_builds)
  if [ -n "$pins" ]; then
    echo "Replacing the image's own builds with the served ones:$pins"
    # Word splitting is wanted: $pins is a list of package=version words.
    if ! sudo -n env APT_CONFIG="$apt_config" apt-get install -y --allow-downgrades \
      --no-install-recommends $pins; then
      echo "WARNING: could not replace the image's own builds."
    fi
  fi
  # A failure is reported, not fatal: the launch check below says what is still missing.
  if ! sudo -n env APT_CONFIG="$apt_config" npx --no-install playwright install-deps webkit; then
    echo "WARNING: could not install WebKit's system libraries."
  fi
  # Playwright's list for Debian 13 lacks libbacktrace0, which its WebKit build links against.
  if ! sudo -n env APT_CONFIG="$apt_config" apt-get install -y --no-install-recommends libbacktrace0; then
    echo "WARNING: could not install libbacktrace0."
  fi
  # The hardened image runs no ldconfig trigger, so the loader's cache doesn't list what apt
  # installed, and Playwright, which reads the cache, reports such libraries as missing.
  if ! sudo -n ldconfig; then
    echo "WARNING: could not refresh the loader's cache."
  fi
else
  echo "WebKit's system libraries are already installed."
fi

# Confirm each browser launches and renders a page, and name what is missing if one doesn't.
if ! node scripts/check-browser.ts; then
  still_missing=$(missing_libs)
  if [ -n "$still_missing" ]; then
    echo "Chromium is missing these system libraries:"
    printf '%s\n' "$still_missing"
  fi
  still_missing=$(missing_webkit_libs)
  if [ -n "$still_missing" ]; then
    echo "WebKit is missing these system libraries:"
    printf '%s\n' "$still_missing"
  fi
  echo "ERROR: headless Chromium and WebKit are not ready for browser tests." >&2
  exit 1
fi
