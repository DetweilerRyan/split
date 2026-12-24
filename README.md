# SplitSmart P2P

A collaborative receipt splitter built with Next.js, React, TypeScript, and Yjs. The MCP server creates each receipt's room on Convex, which stores it and syncs it between browsers. Each browser also keeps a copy in IndexedDB.

This README is a person's entry point: it gets the project up and running with agents in as few steps as possible.

## Convex sync

Browsers sync rooms through [Convex](convex/README.md), and hold no key. When a browser opens a room, it asks `/api/room-pass` for a pass to that room alone. The app's server signs the pass with `ROOM_PASS_PRIVATE_KEY`, and Convex checks it on every call. The route caps bodies at 1 KB, and limits each IP to 30 requests a minute, apart from the MCP server's limit. [Who may open a room](convex/README.md#who-may-open-a-room) says what a pass holds, and whom the server issues it to.

The pass route doesn't authenticate anyone: it issues a pass for any room id the app makes. So anyone who obtains a room link can open the room and edit its data. New room links use a random UUID, which makes rooms hard to discover, but that is obfuscation, not authorization or encryption. Use it only for non-sensitive receipts.

## Getting started

### Install and set up sbx (first time only)

Agents run in a [Docker Sandbox](https://docs.docker.com/ai/sandboxes/), which the `sbx` CLI manages. Install `sbx` 0.53 or newer on the host; Docker Desktop isn't needed. Docker's [install guide](https://docs.docker.com/ai/sandboxes/install/) lists each system's requirements, such as virtualization.

macOS:

```sh
brew trust docker/tap
brew install docker/tap/sbx
```

Windows:

```powershell
winget install -h Docker.sbx
```

Ubuntu:

```sh
curl -fsSL https://get.docker.com | sudo REPO_ONLY=1 sh
sudo apt install docker-sbx
```

Then sign in to Docker, choose the Balanced network policy, and turn on image paste, so you can paste screenshots to an agent:

```sh
sbx login
sbx policy init balanced
sbx settings set clipboard.imagePaste true
```

Give every sandbox your GitHub token, so agents can push and open pull requests. Install the [GitHub CLI](https://cli.github.com/) on the host, then sign in with it. The sign-in adds the [scopes the dev container's GitHub extension needs](docs/sandbox/secrets.md#github-token-scopes). The token stays on the host, as [Sandbox secrets](docs/sandbox/secrets.md) explains.

```sh
gh auth login -h github.com -s read:user,user:email
sbx secret set github -t "$(gh auth token)"
```

### Clone the repository

Clone the repository to a `<path>` of your choice on the host, then change into it:

```sh
git clone https://github.com/DetweilerRyan/split.git <path>
cd <path>
```

### Start a sandbox

The [sandbox kit](.sbx-kits/splitsmart/README.md) runs an agent in an isolated sandbox with the dependencies installed. To create one, run this from `<path>`:

```sh
sbx run --clone --name <name> claude --kit ./.sbx-kits/splitsmart .
```

`<name>` can be any name you choose. It identifies the sandbox in every later `sbx` command. For example:

```sh
sbx run --clone --name splitsmart claude --kit ./.sbx-kits/splitsmart .
```

The first time Claude Code starts in a sandbox, sign in with `/login`. To use an API key instead, store it on the host with `sbx secret set anthropic` before creating the sandbox.

To return to an existing sandbox, running or stopped, run this from any folder. `sbx ls` lists your sandboxes' names.

```sh
sbx run --name splitsmart
```

### Dev container

The dev container runs inside a sandbox, so create the sandbox first. The [dev container README](.devcontainer/README.md) explains each step.

1. Install VS Code's Remote - SSH and Dev Containers extensions.
2. On the host, run `sbx setup ssh`.
3. With Remote - SSH, connect to `<name>.sbx`, using your sandbox's name, such as `splitsmart.sbx`.
4. Open `<path>`, the path you cloned the repository to on the host. A Windows `<path>` such as `C:\Users\me\split` opens as `/c/Users/me/split`.
5. Choose **Dev Containers: Reopen in Container**.

### Running the app

Run the app, in one terminal:

```sh
npm run dev
```

It starts a Convex backend on this machine, empty each time, and deploys [`convex/`](convex/README.md) to it. Then it runs the app against that backend, with a key made for the run. It needs no settings and no Docker. Run it in the sandbox, whose setup downloads the backend, not the dev container.

To open the app from the host, start it on every interface, and publish both ports, with the same number on both sides. The browser reaches the backend at `http://127.0.0.1:3210`, the address the run builds into the page.

```sh
npm run dev -- --hostname 0.0.0.0
sbx port publish <name> 3000:3000
sbx port publish <name> 3210:3210
```

### Deploying

Vercel auto-detects Next.js; use its default output with no SPA rewrites. [`vercel.json`](vercel.json) sets the build command and which branches deploy, as [Deployment](docs/engineering/deployment.md) says. The app uses Next.js's default server/hybrid deployment, and its pages are statically prerendered, and `/api/mcp` and `/api/room-pass` are served on demand. Every build also deploys [`convex/`](convex/README.md) to a Convex deployment, and builds the app against it. [Deployment](docs/engineering/deployment.md#convex) says which variables Vercel and Convex need, and how to set up their keys. The server reads `ROOM_PASS_PRIVATE_KEY` to make rooms and issue passes; browsers need no key. The home page shows the MCP server's address on the host Vercel sets as `VERCEL_PROJECT_PRODUCTION_URL`, production's on previews too; a local build shows `http://localhost:3000/api/mcp`. `src/env.ts` checks these variables. A Vercel production or preview build fails, naming the variable, when `ROOM_PASS_PRIVATE_KEY` or `NEXT_PUBLIC_CONVEX_URL` is missing or malformed, or when `VERCEL_PROJECT_PRODUCTION_URL` is missing. Keep the Vercel project's "Enable access to System Environment Variables" setting on. Without it, Vercel sets no `VERCEL_ENV`, so the build can't tell it's on Vercel, and neither check runs. Links that carried the receipt itself no longer open a room: `/ingest` says so and asks for a new room link. Neither it nor the home page reads the link it was opened from.

## MCP server

`/api/mcp` is an unauthenticated remote MCP server (Streamable HTTP). The `create_receipt_room` tool validates a receipt seed with the shared zod schema in `src/domain/receipt/receiptSeed.ts` (its field descriptions are the extraction rules agents see). It makes a room on Convex holding the receipt, in one step, and returns the room's `/r/<room>` link, as text and as `structuredContent.roomUrl`. When Convex fails or refuses, or the server isn't set up to reach it, it returns a tool error and no link. `skill://receipt-generation/SKILL.md` serves the skill file. POST bodies are capped at 64 KB (413), and `tools/call` is limited to 30/min per client IP (IPv6 by /64, an embedded IPv4 address by that address) with a JSON-RPC 429 and `Retry-After`. The in-app limiter is per-instance and best effort. The per-IP limit across instances is a Vercel Firewall rule: 30 POSTs a minute to `/api/mcp` and `/api/room-pass` together. [`vercel/firewall.json`](vercel/firewall.json) holds the project's whole firewall configuration, and [the Firewall workflow](docs/engineering/ci.md#the-firewall-workflow) applies it, replacing whatever the dashboard holds. Try it with `npx @modelcontextprotocol/inspector` against `http://localhost:3000/api/mcp`.

Room IDs use the `urn:split:room:<uuid>` format, and a room's link is `/r/<room>`; [Next.js](docs/engineering/nextjs.md#routing-and-the-url) says how the link carries the id. A room path that carries no room id says the link looks incomplete or mistyped. Claims are stored as flat `itemId::participantId` values in Yjs, so peers' claims merge without replacing nested item data. The items, prices, title, currency, total, tax and service charge stay as the room was created with them. Anyone in the room can change the display currency, its rate, the bank charge, and each tip the receipt didn't record.

## Currencies

Each receipt room stores an ISO 4217 `currency` (default `USD`, so legacy rooms without one open as USD). It is synced through Yjs and included in receipt seeds. The app shows amounts and the rate in the viewer's number format, through `Intl.NumberFormat`. Splitting uses integer minor units, by the currency's exponent (`JPY` 0, `USD` 2, `KWD` 3), with remainders distributed deterministically so what everyone owes adds up exactly. The exponent is ISO 4217's minor units, which [the generated list](scripts/iso4217/README.md#what-it-writes) records, not the runtime's, so every phone splits alike. [Wording](docs/user-experience/wording.md#money) says how many decimals an amount shows.

Optionally choose a display currency under **Tip and exchange rate** in the room's menu to see what each person owes, converted. Rates come from [Frankfurter](https://frankfurter.dev) (ECB data, no API key) fetched client-side and cached in IndexedDB; the rate and its date are stored on the receipt so all phones see identical values. Offline, with no cached or stored rate, amounts show in the receipt currency only. The rate can also be typed in.
