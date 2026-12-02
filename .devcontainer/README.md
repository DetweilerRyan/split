# SplitSmart dev container

The dev container opens VS Code inside a Docker Sandbox, with the repository's dependencies, browser, extensions and settings ready. The root [README](../README.md#dev-container) has the short steps; this document explains them.

The container runs only inside a clone-mode sandbox made from the [sandbox kit](../.sbx-kits/splitsmart/README.md). It needs the sandbox's Docker daemon and its `/run/sandbox/source` mount, so it doesn't run on the host directly.

## Before you start

- **Create the sandbox** with the command in the root [README](../README.md#start-a-sandbox), and note the name you gave it.
- **Install VS Code on the host,** with the Remote - SSH and Dev Containers extensions. Remote - SSH reaches the sandbox; Dev Containers then builds and opens the container inside it.

## Opening it

1. **Set up SSH on the host.** Run `sbx setup ssh` once. Remote - SSH can then connect to a sandbox as `<name>.sbx`.
2. **Wait for the sandbox's setup to finish.** The kit's [startup checks](../.sbx-kits/splitsmart/README.md#start-and-verify) say how to tell. The container installs dependencies too, and two installs mustn't run at once.
3. **Connect to the sandbox.** In VS Code, run **Remote-SSH: Connect to Host…** and choose `<name>.sbx`, where `<name>` is your sandbox's name.
4. **Open the main checkout.** The repository has the same path inside the sandbox and the dev container as on the host: the `<path>` you [cloned it to](../README.md#clone-the-repository). A Windows path such as `C:\Users\me\split` becomes `/c/Users/me/split`. Open that path, not a worktree folder under `.claude/worktrees/`. A worktree's Git metadata lives in the main checkout's `.git`, which the container mounts only when the main checkout is its workspace. The worktrees are visible inside it.
5. **Reopen in the container.** Run **Dev Containers: Reopen in Container**. The first time, VS Code builds the image and runs the post-create command, which takes a few minutes. Later opens reuse the image.

## What it sets up

[`devcontainer.json`](devcontainer.json) configures the container, and [`Dockerfile`](Dockerfile) builds its image.

- **Image:** the Node.js image, plus the system libraries headless Chromium needs. The container's user has no `sudo`, so the image installs them at build time. The `playwright` version in `package.json` decides which libraries.
- **Post-create command:** `sh scripts/prepare-sandbox.sh`. It checks the same lockfile as the sandbox, and installs the dependencies and the browser only if they're missing or out of date.
- **Extensions and settings:** listed under `customizations.vscode` in `devcontainer.json`, each with a comment saying what it's for.
- **Workspace:** mounted at its existing path in the sandbox.
- **Host source:** `/run/sandbox/source` is mounted read-only at the same path. Git needs it to resolve the clone's object alternates, which point into the host checkout. Mounting it read-only means Git doesn't rewrite them or race the host's Git operations. The container can read the host source through it, as the sandbox can.
- **Docker:** the container uses the sandbox's Docker daemon.
- **GitHub:** the container routes its traffic through the `sbx` proxy and trusts the proxy's certificate. The proxy adds the GitHub token you stored on the host, as [Sandbox secrets](../docs/sandbox/secrets.md) explains. So Git and the GitHub Pull Requests extension work without the token entering the container. The extension reads a placeholder token from `GITHUB_OAUTH_TOKEN`, and the proxy replaces it.
  - **Don't sign in to GitHub in VS Code.** A sign-in hands the extension your real token inside the container. If you've signed in, sign out from the Accounts menu.

## Troubleshooting

- **Docker can't pull the Node.js image:** check the sandbox's network policy, and approve the registry access it asks for.
- **Extensions don't install:** the kit's [network section](../.sbx-kits/splitsmart/README.md#network-and-credentials) lists the marketplace hosts they need.
- **The build fails with `no space left on device`:** the sandbox's Docker has its own disk, which old images and build cache fill. In a terminal in the sandbox, such as Remote - SSH's, check it with `df -h /var/lib/docker` and `docker system df`. Then free space and choose **Retry**:

  ```sh
  docker builder prune -af
  docker image prune -a
  ```

  `docker image prune -a` asks first, then deletes every image no container uses, including an older dev container image. VS Code rebuilds what it needs.

- **The Oxc extension says `Failed to find type-aware linter executable`:** it started while the post-create command was reinstalling `node_modules`. Once the command finishes, run **Developer: Reload Window**. Don't install `oxlint-tsgolint`, as the message suggests: [`.oxlintrc.json`](../.oxlintrc.json) uses `tsrs`.

- **The GitHub Pull Requests extension asks you to sign in:** its output channel, **GitHub Pull Request**, should say `Successfully authenticated using GITHUB_OAUTH_TOKEN environment variable.` If it doesn't, store the token on the host as [Sandbox secrets](../docs/sandbox/secrets.md#a-built-in-service) says, then run **Dev Containers: Rebuild Container**.

- **The post-create command failed:** read its output in VS Code's terminal, then rerun `sh scripts/prepare-sandbox.sh` from the repository root inside the container.
