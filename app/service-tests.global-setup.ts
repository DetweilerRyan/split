// The Convex backend the service tests run against, which `npm run test:service` starts before
// them and stops after. Each test reads what it needs with `inject()`: this setup is the tests'
// root, the one service-test module that imports test-environment/.

import type { TestProject } from 'vitest/node';

import { startConvexBackend } from '../test-environment/startConvexBackend';

// oxlint-disable-next-line ambient/no-global-declarations -- Vitest types `inject()` by augmenting `vitest`'s ProvidedContext; this adds only strings
declare module 'vitest' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Vitest declares ProvidedContext as an interface, and only an interface can add
  export interface ProvidedContext {
    /** Where the Convex backend listens, with the functions in convex/ deployed to it. */
    readonly convexUrl: string;
    /** The private key that signs the room passes that backend takes, as the server's variable. */
    readonly roomPassPrivateKey: string;
    /** That backend's admin key, which may run the functions Convex runs by the clock. */
    readonly convexAdminKey: string;
  }
}

type Provider = Readonly<Pick<TestProject, 'provide'>>;
type Stop = () => void;

export default async function setup(project: Provider): Promise<Stop> {
  const backend = await startConvexBackend('split-service-tests');
  project.provide('convexUrl', backend.url);
  project.provide('roomPassPrivateKey', backend.roomPassPrivateKey);
  project.provide('convexAdminKey', backend.adminKey);
  return backend.stop;
}
