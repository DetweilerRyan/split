# SplitSmart Docker Sandbox kit

This local [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) mixin provisions Node.js 26, installs the dependencies in `package-lock.json`, and installs the headless Chromium and WebKit that the browser tests run in. It also installs stress-ng, pulls the Liveblocks dev server image that the service tests and `npm run liveblocks` run, and fetches the program that runs the data service on this machine, for the end-to-end tests, `npm run data-service` and `npm run data-service:codegen`. It is a v3 kit: current built-in `sbx` agents use v3 and cannot load v2 mixins.

## Start and verify

Install a current version of Docker Sandboxes (`sbx` 0.53 or newer recommended) and an agent supported by `sbx`. You do not need Docker or Buildx installed on the host: `sbx` builds the local source kit in its builder sandbox. Sign in with `sbx login` if required. From the host's main repository checkout:

```sh
sbx run --clone --name splitsmart claude --kit ./.sbx-kits/splitsmart .
```

Creating the sandbox builds the kit and checks its compatibility with the agent; the startup checks below verify provisioning separately. `sbx kit validate` on 0.46, and `sbx kit validate --offline` on 0.54, report that this v3 source kit has no kit builder configured. That error alone does not establish that the kit is invalid. If the builder sandbox fails to start, inspect `sbx kit builder status` and update `sbx`; version 0.53 includes a fix for the builder's privileged access.

Replace `claude` with another supported v3 agent. Kit selection and `--clone` apply when the sandbox is created; use a different name to try a changed kit or a separate sandbox. The local kit is built at creation; it does not need to be published.

Startup runs alongside the agent. Inside the sandbox, wait until `~/.cache/splitsmart-kit.log` says `SplitSmart setup complete` before using the dependencies. Inspect the log for errors; retry from the repository root with `sh scripts/prepare-sandbox.sh`. The script serializes its own installs and skips `npm ci` when the manifests, Node and npm versions have not changed. If `node_modules` needs repair, remove its `.splitsmart-install` marker and rerun the script. Do not run other package installations concurrently.

On every start the script also provisions headless Chromium and WebKit, the browsers the [browser test projects](../../docs/engineering/testing/testing-conventions.md#which-browsers-the-tests-run-in) run in:

- It installs the Chromium and WebKit builds that the `playwright` version pinned in the lockfile names, about 273 MB and 256 MB on a first start.
- It installs the system libraries each browser needs, through `sudo` and Playwright's `install-deps`, only while `ldd` reports one missing. On a first start, the sandbox image lacks about a hundred packages for Chromium, and over two hundred more for WebKit.
- Before WebKit's libraries, it replaces the image's own builds of cairo, pango and libglvnd with the builds its apt sources serve, which apt reports as downgrades. It does this only while one of them is the image's own build, after updating apt's lists. It then installs `libbacktrace0`, which Playwright's list lacks, and refreshes the loader's cache with `ldconfig`, which the image doesn't run itself. [README.meta.md](README.meta.md#webkits-libraries-replace-some-of-the-images-own-builds) says why.
- Every apt step runs with a configuration that forbids removing a package, so a step that would remove one fails instead, and that keeps config files the machine has changed.
- It checks that each browser launches and renders a page (`scripts/check-browser.ts`).

Then it installs stress-ng from apt, if it's missing, for the loaded runs of [`npm run test:flaky`](../../docs/engineering/testing/motion-testing.md#measuring-how-often-one-fails). If that fails, the log has a warning and setup goes on.

Then it pulls the image [`test-environment/liveblocksDevServer.ts`](../../test-environment/liveblocksDevServer.ts) names, unless it's already pulled, so a test run never downloads it.

Last, it runs the data service once, which downloads that program the first time. If that fails, the log has what its CLI said, and setup stops.

The kit also sets `TZ=Etc/UTC` for the agent's shells, by adding it once to `/etc/sandbox-persistent.sh`. When that file isn't writable, the log says so, and the shells keep their own zone. The dev container sets the same zone. Node 26's `Temporal` throws when it formats a date under a POSIX zone such as `EST5`.

Later starts skip the download and apt, and the log says so (`Headless Chromium and WebKit are already installed.`). `SplitSmart setup complete` appears only once the launch check passes, the image is pulled and the data service has run. If the launch check fails, the log names any library still missing, for each browser. If the pull fails, check that the sandbox may reach `ghcr.io`.

```sh
cat ~/.cache/splitsmart-kit.log
node --version
npm --version
npm test
npm run build
npm run dev -- --hostname 0.0.0.0
```

To reach the development server from the host, run `sbx port publish splitsmart 3000` on the host and use the loopback address shown by `sbx port ls splitsmart`. Storybook's dev server, `npm run storybook`, listens on port 6006 on every interface; publish it with `sbx port publish splitsmart 6006:6006`, so the links agents give use the same port, as [Stories](../../docs/engineering/stories.md#viewing-them) says. Published ports can be accessed by other local processes. Stop forwarding with `sbx port unpublish`; see Docker's [port instructions](https://docs.docker.com/ai/sandboxes/workflows/development/#accessing-services-in-the-sandbox).

## Clone mode and VS Code

The sandbox works in a separate clone; the host checkout is read-only at `/run/sandbox/source`. Host edits do not appear in the clone until committed and fetched. Push a branch from the sandbox, or while it is running fetch it on the host with `git fetch sandbox-splitsmart`. **Removing the sandbox deletes the clone, including unpushed commits and untracked files**; push or fetch the work first. Start from the main checkout, not a linked host worktree. See [Docker's Git workflow](https://docs.docker.com/ai/sandboxes/workflows/git/#clone-mode).

For VS Code, open the sandbox in the [dev container](../../.devcontainer/README.md).

## Network and credentials

The kit requests runtime access to these hosts:

- `registry.npmjs.org`, for the lockfile.
- `github.com` and `api.github.com`, for Git and the GitHub CLI.
- `cdn.playwright.dev`, `playwright.download.prss.microsoft.com` and `playwright.azureedge.net`, for the browser downloads.
- `ghcr.io` and `pkg-containers.githubusercontent.com`, for the Liveblocks dev server image.
- `version.convex.dev` and `release-assets.githubusercontent.com`, for the data service, which is Convex's own backend: setup fetches it, and the end-to-end tests, `npm run data-service` and `npm run data-service:codegen` run it. Convex's CLI asks the first which version to get, and downloads it from a GitHub release, once.
- `registry-1.docker.io`, `auth.docker.io` and `production.cloudfront.docker.com`, for Docker Hub: actionlint's image and the dev container's Node.js image.
- `www.six-group.com`, for SIX's ISO 4217 lists, which [the ISO 4217 generator](../../scripts/iso4217/README.md) downloads.
- `storybook.js.org`, for Storybook's dev server: its update check and its What's new notice. Its telemetry, which would reach the same host, is off.
- `marketplace.visualstudio.com`, with the `*.gallery.vsassets.io` and `*.gallerycdn.vsassets.io` publisher subdomains, for the dev container's VS Code extensions.

The app, its stories and its browser tests load their fonts from npm packages, so none of them requests a font host.

Chromium's and WebKit's system libraries, and stress-ng, come from the image's own apt sources. Agent kits and host policies may add or restrict access. Check redirect destinations and request narrowly scoped host approvals when needed; do not broaden the policy just to suppress an error. Application features may require additional network access, for example the optional exchange-rate service.

Keep tokens on the host: [Sandbox secrets](../../docs/sandbox/secrets.md) says how to give the sandbox a credential through the `sbx` proxy, and which secrets this repository uses.

## Changing this document

The reasons for the kit's choices are in [README.meta.md](README.meta.md). Read it only when changing or questioning them.
