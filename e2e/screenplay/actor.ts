import { devices, type Browser, type Page } from '@playwright/test';
import type { z } from 'zod';

import type { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import type { ReadonlyURL } from '@/utils/types/readonlyURL';

import { allowedHosts } from '../thisMachine';
import { connectToMcpServer, type McpSession, type ToolResult } from './mcp';

/** Something an actor does, made of interactions with the abilities the actor has. */
export type Task = (actor: Actor) => Promise<void>;
/** Something an actor finds out. A question that returns a Locator lets `expect` retry it. */
export type Question<T> = (actor: Actor) => T;

/** What an actor can remember between steps. */
export type Notes = {
  /** The receipt an assistant sends the MCP tool, as JSON: its ids aren't parsed yet. */
  readonly receipt: z.input<typeof receiptSeedSchema>;
  readonly toolResult: ToolResult;
  /** The id of the room the actor opened last, read from its address as the app reads it. */
  readonly roomId: string;
  /**
   * The name the actor's phone remembers across rooms, or `null` for none, as their last join
   * chose. A phone that never joined remembers none.
   */
  readonly rememberedName: string | null;
  /** The status the app answered the link the actor checked last with. */
  readonly linkStatus: number;
};

// SplitSmart is designed for phones first, so every actor browses on one.
const phone = { ...devices['Pixel 7'], locale: 'en-US' };

/**
 * A person or assistant in a scenario. Each actor gets abilities as they first need them:
 * a browser of their own (a separate context, so separate storage and identity) and an MCP
 * client session.
 */
export type Actor = {
  readonly name: string;
  /** Where the Liveblocks dev server the app syncs through is. */
  readonly liveblocksDevServerUrl: string;
  readonly attemptsTo: (...tasks: readonly Task[]) => Promise<void>;
  readonly answer: <T>(question: Question<T>) => T;
  readonly browseTheWeb: () => Promise<Page>;
  /** The browser page, for questions; throws if the actor never opened one. */
  readonly page: Page;
  /** Whether the actor has opened a browser page, so `page` won't throw. */
  readonly hasBrowsed: () => boolean;
  readonly useMcpServer: () => Promise<McpSession>;
  readonly remember: <K extends keyof Notes>(key: K, value: Notes[K]) => void;
  readonly recall: <K extends keyof Notes>(key: K) => Notes[K];
  /** Whether the actor remembers anything as `key`, so `recall` won't throw. */
  readonly knows: (key: keyof Notes) => boolean;
  readonly exit: () => Promise<void>;
};

/** How an actor's browser differs from the browser Playwright launched. */
export type BrowserTraits = {
  /**
   * The browser has no `Temporal`, as Safari and every iOS browser don't, so the app loads its
   * polyfill. Playwright's Chromium has it built in, so it's removed before any page script runs.
   */
  readonly lacksTemporal: boolean;
};

/**
 * Throws unless the app in `page` ran on the polyfill's `Temporal`. Without this, a run meant to
 * lack `Temporal` that kept Chromium's own would pass while testing nothing new. A built-in
 * function prints as `[native code]`; the polyfill's are JavaScript.
 */
async function confirmPolyfilled(page: Page): Promise<void> {
  const found = await page.evaluate(() => {
    // oxlint-disable-next-line intl/no-default-time-zone -- this asks whether the page has Temporal, and reads no time zone.
    if (typeof Temporal === 'undefined') return 'no Temporal';
    // oxlint-disable-next-line intl/no-default-time-zone -- this prints the function to see whose it is, and calls nothing.
    const native = Function.prototype.toString.call(Temporal.Now.instant).includes('[native code]');
    return native ? "Chromium's own Temporal" : 'the polyfill';
  });
  if (found !== 'the polyfill')
    throw new Error(`The app ran with ${found}, so this run without Temporal tested nothing new.`);
}

/** The servers an actor's browser may reach, which playwright.config.ts names. */
export type Servers = {
  /** The app's address. */
  readonly baseURL: string;
  /** The Liveblocks dev server's address. */
  readonly liveblocksDevServerUrl: string;
};

/**
 * The servers from Playwright's `use` options, or an error naming the option playwright.config.ts
 * left unset.
 */
export function serversFrom(baseURL: string | undefined, liveblocksDevServerUrl: string): Servers {
  if (baseURL === undefined || baseURL === '')
    throw new Error('playwright.config.ts must set use.baseURL.');
  if (liveblocksDevServerUrl === '')
    throw new Error('playwright.config.ts must set use.liveblocksDevServerUrl.');
  return { baseURL, liveblocksDevServerUrl };
}

/**
 * A new actor called `name`, who browses the app at `servers.baseURL` in a context of their own on
 * `browser`, with `traits`.
 */
export function createActor(
  name: string,
  browser: Browser,
  { baseURL, liveblocksDevServerUrl }: Servers,
  traits: BrowserTraits,
): Actor {
  let page: Page | undefined;
  let mcp: McpSession | undefined;
  const servers = allowedHosts([baseURL, liveblocksDevServerUrl]);
  function isElsewhere(url: ReadonlyURL): boolean {
    return !servers.has(url.host);
  }
  const notes = new Map<keyof Notes, Notes[keyof Notes]>();

  async function attemptsTo(...tasks: readonly Task[]): Promise<void> {
    for (const task of tasks) await task(actor);
  }

  function answer<T>(question: Question<T>): T {
    return question(actor);
  }

  async function browseTheWeb(): Promise<Page> {
    if (page === undefined) {
      // Tests stay offline: the browser registers no service worker, and refuses any request or
      // WebSocket to a server but the app and the Liveblocks dev server, such as web fonts.
      // playwright.config.ts stops what no route sees, such as WebRTC and a worker's WebSocket.
      // e2e/offline.spec.ts checks that none of these reaches another server.
      const context = await browser.newContext({ ...phone, baseURL, serviceWorkers: 'block' });
      await context.route(isElsewhere, (route) => route.abort('blockedbyclient'));
      await context.routeWebSocket(isElsewhere, (socket) =>
        socket.close({ code: 1008, reason: 'Tests stay offline.' }),
      );
      if (traits.lacksTemporal) {
        await context.addInitScript(() => Reflect.deleteProperty(globalThis, 'Temporal'));
      }
      page = await context.newPage();
    }
    return page;
  }

  function openedPage(): Page {
    if (page === undefined) throw new Error(`${name} has not opened a browser yet.`);
    return page;
  }

  async function useMcpServer(): Promise<McpSession> {
    mcp ??= await connectToMcpServer(new URL('/api/mcp', baseURL));
    return mcp;
  }

  function remember<K extends keyof Notes>(key: K, value: Notes[K]): void {
    notes.set(key, value);
  }

  function recall<K extends keyof Notes>(key: K): Notes[K] {
    if (!notes.has(key)) throw new Error(`${name} doesn't remember a ${key}.`);
    return notes.get(key) as Notes[K];
  }

  async function exit(): Promise<void> {
    try {
      if (traits.lacksTemporal && page !== undefined) await confirmPolyfilled(page);
    } finally {
      await mcp?.close();
      await page?.context().close();
    }
  }

  const actor: Actor = {
    name,
    liveblocksDevServerUrl,
    attemptsTo,
    answer,
    browseTheWeb,
    get page() {
      return openedPage();
    },
    hasBrowsed: () => page !== undefined,
    useMcpServer,
    remember,
    recall,
    knows: (key) => notes.has(key),
    exit,
  };
  return actor;
}
