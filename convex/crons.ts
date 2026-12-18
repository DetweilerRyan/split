import { cronJobs, makeFunctionReference } from 'convex/server';

// What Convex runs by the clock. Convex reads this file's default export when it deploys.

const crons = cronJobs();

crons.interval(
  'take off phones that left a room nobody is in',
  { hours: 1 },
  makeFunctionReference<'mutation', Readonly<Record<string, never>>, null>('here:sweep'),
  {},
);

export default crons;
