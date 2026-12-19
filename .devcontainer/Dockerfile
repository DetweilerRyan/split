FROM node:26-bookworm

# Headless Chromium's and WebKit's system libraries, for the browser test projects. They're
# installed here, at build time, because the container's user has no sudo;
# scripts/prepare-dependencies.sh then downloads the browsers themselves as that user. Playwright
# owns the list of libraries, and the version pinned in package.json decides which list. The build
# context is the repository root.
# jq is for scripts/check-firewall-config.sh and scripts/firewall-patch.sh, which the tooling
# tests run. stress-ng is the load beside which `npm run test:flaky` measures a test file.
COPY package.json /tmp/splitsmart/package.json
RUN version=$(node -p "require('/tmp/splitsmart/package.json').devDependencies.playwright") \
    && npx --yes "playwright@${version}" install-deps chromium webkit \
    && apt-get install -y --no-install-recommends jq stress-ng \
    && rm -rf /var/lib/apt/lists/* /tmp/splitsmart /root/.npm
