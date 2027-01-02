# SplitSmart P2P

A collaborative receipt splitter built with Next.js, React, TypeScript, and Yjs. The MCP server creates each receipt's room on the data service. That service keeps the app's data, and sends each change to every browser as it happens. Each browser also keeps a copy in IndexedDB.

This README is a person's entry point: it gets the project up and running with agents in as few steps as possible.

## How rooms sync

Browsers sync rooms through [the data service](convex/README.md), and hold no key. A room is one Yjs document, which the data service merges with what browsers send. The MCP server makes each room there. Each browser keeps an anonymous id, `urn:split:user:session:<uuid>`, in `localStorage`. It's the id the browser is listed under in a room until its person joins.

Nothing authenticates anyone: the data service takes any room id the app makes. So anyone who obtains a room link can open the room and edit its data. New room links use a random UUID, which makes rooms hard to discover, but that is obfuscation, not authorization or encryption. Use it only for non-sensitive receipts. Nothing limits how often a browser calls the data service.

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

Run the data service and the app in two terminals:

```sh
npm run data-service
npm run dev
```

`npm run data-service` runs the data service on this machine, with no account, and deploys [`convex/`](convex/README.md)'s functions to it as they change. It writes its address to `.env.local`, which `npm run dev` reads, so start it first. Stop it before `npm run test:e2e`, as [End-to-end testing](docs/engineering/testing/end-to-end-testing.md#before-a-run) says. To open the app from the host, publish both ports, with the same number on both sides. The browser reaches the data service at `http://127.0.0.1:3210`, the address in `.env.local`.

```sh
sbx port publish <name> 3000:3000
sbx port publish <name> 3210:3210
```

### Deploying

Vercel auto-detects Next.js; use its default output with no SPA rewrites. [`vercel.json`](vercel.json) sets the build command and which branches deploy, as [Deployment](docs/engineering/deployment.md) says. The app uses Next.js's default server/hybrid deployment, and its pages are statically prerendered, and `/api/mcp` and `/api/liveblocks-auth` are served on demand. Nothing in the app calls the second now. Each build also deploys [`convex/`](convex/README.md)'s functions to the data service, once the app has built. The deploy needs a `CONVEX_DEPLOY_KEY` in the Vercel Preview and Production environments, as [Deployment](docs/engineering/deployment.md#the-data-service) says. It gives the build `NEXT_PUBLIC_CONVEX_URL`, its deployment's address, which the browser and the server reach rooms on; leave it unset on Vercel. The end-to-end tests set it to the data service on this machine, as [End-to-end testing](docs/engineering/testing/end-to-end-testing.md#how-the-conventions-apply) says. The home page shows the MCP server's address on the host Vercel sets as `VERCEL_PROJECT_PRODUCTION_URL`, production's on previews too; a local build shows `http://localhost:3000/api/mcp`. `src/env.ts` checks these variables. A Vercel production or preview build fails, naming the variable, when `NEXT_PUBLIC_CONVEX_URL` is missing or malformed, or when `VERCEL_PROJECT_PRODUCTION_URL` is missing. Keep the Vercel project's "Enable access to System Environment Variables" setting on. Without it, Vercel sets no `VERCEL_ENV`, so the build can't tell it's on Vercel, and neither check runs. Links that carried the receipt itself no longer open a room: `/ingest` says so and asks for a new room link. Neither it nor the home page reads the link it was opened from.

## MCP server

`/api/mcp` is an unauthenticated remote MCP server (Streamable HTTP). The `create_receipt_room` tool validates a receipt seed with the shared zod schema in `src/domain/receipt/receiptSeed.ts` (its field descriptions are the extraction rules agents see). It creates a room on the data service holding the receipt, and returns the room's `/r/<room>` link, as text and as `structuredContent.roomUrl`. When the data service fails or `NEXT_PUBLIC_CONVEX_URL` is missing, it returns a tool error and no link. A call to the data service that times out, after 8 seconds, may still have made its room, under an id nobody was given. `skill://receipt-generation/SKILL.md` serves the skill file. POST bodies are capped at 64 KB (413), and `tools/call` is limited to 30/min per client IP (IPv6 by /64, an embedded IPv4 address by that address) with a JSON-RPC 429 and `Retry-After`. The in-app limiter is per-instance and best effort. The per-IP limit across instances is a Vercel Firewall rule: 30 POSTs a minute to `/api/mcp` and `/api/liveblocks-auth` together. [`vercel/firewall.json`](vercel/firewall.json) holds the project's whole firewall configuration, and [the Firewall workflow](docs/engineering/ci.md#the-firewall-workflow) applies it, replacing whatever the dashboard holds. Try it with `npx @modelcontextprotocol/inspector` against `http://localhost:3000/api/mcp`.

Room IDs use the `urn:split:room:<uuid>` format, and a room's link is `/r/<room>`; [Next.js](docs/engineering/nextjs.md#routing-and-the-url) says how the link carries the id. A room path that carries no room id says the link looks incomplete or mistyped. Claims are stored as flat `itemId::participantId` values in Yjs, so peers' claims merge without replacing nested item data. The items, prices, title, currency, total, tax and service charge stay as the room was created with them. Anyone in the room can change the display currency, its rate, the bank charge, and each tip the receipt didn't record.

## Currencies

Each receipt room stores an ISO 4217 `currency` (default `USD`, so legacy rooms without one open as USD). It is synced through Yjs and included in receipt seeds. The app shows amounts and the rate in the viewer's number format, through `Intl.NumberFormat`. Splitting uses integer minor units, by the currency's exponent (`JPY` 0, `USD` 2, `KWD` 3), with remainders distributed deterministically so what everyone owes adds up exactly. The exponent is ISO 4217's minor units, which [the generated list](scripts/iso4217/README.md#what-it-writes) records, not the runtime's, so every phone splits alike. [Wording](docs/user-experience/wording.md#money) says how many decimals an amount shows.

Optionally choose a display currency under **Tip and exchange rate** in the room's menu to see what each person owes, converted. Rates come from [Frankfurter](https://frankfurter.dev) (ECB data, no API key) fetched client-side and cached in IndexedDB; the rate and its date are stored on the receipt so all phones see identical values. Offline, with no cached or stored rate, amounts show in the receipt currency only. The rate can also be typed in.
