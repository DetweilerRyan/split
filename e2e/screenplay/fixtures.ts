import { createBdd, test as base } from 'playwright-bdd';
import { type Actor, createActor } from './actor';

/** The options a project in playwright.config.ts may set for every scenario it runs. */
export type CastOptions = { readonly browserLacksTemporal: boolean };

/**
 * The scenario's cast: the same name always gives the same actor within one scenario. A project
 * in playwright.config.ts sets `browserLacksTemporal` to run every scenario without `Temporal`.
 */
export const test = base.extend<{ readonly actorCalled: (name: string) => Actor }, CastOptions>({
  browserLacksTemporal: [false, { option: true, scope: 'worker' }],
  actorCalled: async ({ browser, baseURL, browserLacksTemporal }, use) => {
    if (baseURL === undefined || baseURL === '')
      throw new Error('playwright.config.ts must set use.baseURL.');
    const cast = new Map<string, Actor>();
    await use((name) => {
      let actor = cast.get(name);
      if (actor === undefined) {
        actor = createActor(name, browser, baseURL, { lacksTemporal: browserLacksTemporal });
        cast.set(name, actor);
      }
      return actor;
    });
    await Promise.all([...cast.values()].map((actor) => actor.exit()));
  },
});

export const { Given, When, Then } = createBdd(test);
