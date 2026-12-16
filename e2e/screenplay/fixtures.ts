import { createBdd, test as base } from 'playwright-bdd';

import { assertNoBarriers, scanForBarriers } from './accessibility';
import { type Actor, createActor, serversFrom } from './actor';

/** Attaches a JSON document to the scenario's report. */
type AttachJson = (name: string, json: string) => Promise<void>;

/**
 * Scans the page each actor ends a passing scenario on, so every screen a scenario reaches is
 * checked for accessibility barriers. Checks axe couldn't decide are attached to the report.
 */
async function scanWhereActorsEnded(cast: readonly Actor[], attach: AttachJson): Promise<void> {
  for (const actor of cast.filter((member) => member.hasBrowsed())) {
    const scan = await scanForBarriers(actor.page);
    if (scan.undecided.length > 0) {
      await attach(
        `accessibility checks to do by eye, for ${actor.name}`,
        JSON.stringify(scan.undecided, null, 2),
      );
    }
    assertNoBarriers(`The page ${actor.name} ended the scenario on`, scan);
  }
}

/** The options playwright.config.ts, or a project in it, sets for every scenario it runs. */
export type CastOptions = {
  readonly browserLacksTemporal: boolean;
  /** Where the Liveblocks dev server is, which only playwright.config.ts knows. */
  readonly liveblocksDevServerUrl: string;
};

/** The fixtures every scenario has. */
type CastFixtures = {
  /** The scenario's actors so far, by name. */
  // oxlint-disable-next-line readonly/types -- the cast grows as `actorCalled` meets each new name.
  readonly cast: Map<string, Actor>;
  readonly actorCalled: (name: string) => Actor;
  /** The other actors in the scenario so far who have opened a page, besides `name`. */
  readonly othersBrowsingBesides: (name: string) => readonly Actor[];
};

/**
 * The scenario's cast: the same name always gives the same actor within one scenario. A project
 * in playwright.config.ts sets `browserLacksTemporal` to run every scenario without `Temporal`, and
 * the config sets `liveblocksDevServerUrl` for every project.
 */
export const test = base.extend<CastFixtures, CastOptions>({
  browserLacksTemporal: [false, { option: true, scope: 'worker' }],
  liveblocksDevServerUrl: ['', { option: true, scope: 'worker' }],
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from its first parameter's pattern, and this one has none.
  cast: async ({}, use) => {
    await use(new Map<string, Actor>());
  },
  othersBrowsingBesides: async ({ cast }, use) => {
    await use((name) =>
      [...cast.values()].filter((actor) => actor.name !== name && actor.hasBrowsed()),
    );
  },
  actorCalled: async (
    { browser, baseURL, browserLacksTemporal, liveblocksDevServerUrl, cast },
    use,
    testInfo,
  ) => {
    const servers = serversFrom(baseURL, liveblocksDevServerUrl);
    await use((name) => {
      let actor = cast.get(name);
      if (actor === undefined) {
        actor = createActor(name, browser, servers, { lacksTemporal: browserLacksTemporal });
        cast.set(name, actor);
      }
      return actor;
    });
    try {
      // A scenario that already failed is reported for that; a scan would only add noise.
      if (testInfo.status === testInfo.expectedStatus) {
        await scanWhereActorsEnded([...cast.values()], (name, json) =>
          testInfo.attach(name, { body: json, contentType: 'application/json' }),
        );
      }
    } finally {
      await Promise.all([...cast.values()].map((actor) => actor.exit()));
    }
  },
});

export const { Given, When, Then } = createBdd(test);
