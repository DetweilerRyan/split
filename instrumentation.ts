// Next.js runs this on the server. See
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md.
// docs/engineering/observability.md says what a server log line may hold.

import type { Instrumentation } from 'next';

import { requestErrorLine } from './src/utils/requestErrorLine';

/**
 * Logs each error a request throws on the server as one line, the same way each time, with the
 * request's path and its route. It leaves out the request's headers, which can carry a token. It
 * takes only the parts of Next's arguments it reads.
 */
export function onRequestError(
  error: unknown,
  request: Readonly<Pick<Parameters<Instrumentation.onRequestError>[1], 'path' | 'method'>>,
  context: Readonly<Pick<Parameters<Instrumentation.onRequestError>[2], 'routePath' | 'routeType'>>,
): void {
  console.error(
    requestErrorLine(error, {
      path: request.path,
      routePath: context.routePath,
      routeType: context.routeType,
      method: request.method,
    }),
  );
}
