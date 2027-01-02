import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { createMcpHandler } from 'mcp-handler';

import { createParticipantId } from '@/domain/receipt/participantId';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { dataServiceUrl } from '@/env';
import { seedUpdate } from '@/sync/seedCodec';
import type { ErrorRoute } from '@/utils/requestErrorLine';

import { convexRoomHost } from '../_convex/convexRoomHost';
import { isRateLimited } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import {
  type CreateReceiptRoomDeps,
  createReceiptRoom,
  receiptRoomOutputSchema,
  receiptRoomToolDescription,
} from './_mcp-route/createReceiptRoom';
import { type GuardMcpConfig, guardMcp } from './_mcp-route/mcpGuard';

const SKILL_URI = 'skill://receipt-generation/SKILL.md';

/**
 * This route, as Next names it to `onRequestError`, so the tool's own error lines read alike. A
 * tool call comes as a POST to this one path, so the line needs nothing of the request.
 */
const toolRoute: ErrorRoute = {
  path: '/api/mcp',
  routePath: '/api/mcp',
  routeType: 'route',
  method: 'POST',
};

/**
 * How long the call to the data service may take. The route has `maxDuration`'s 30 s, and each tool call has
 * a client of its own, so one that times out still leaves time to answer, and the agent hears why.
 */
const DATA_SERVICE_CALL_WITHIN_MS = 8_000;

/** The guard's cap on a body, and its limit of 30 tool calls a minute for each client. */
const guardConfig: GuardMcpConfig = { maxBodyBytes: 64 * 1024, limit: 30, windowMs: 60_000 };

// The route is the composition root, so it reads the environment and the clock (#299). It reads
// the URL on each tool call, since a local `next build` runs without it. It names the variable in
// full, so Next inlines the URL at build time, as it does in the browser, and both
// reach the same deployment of the data service.
const roomDeps: CreateReceiptRoomDeps = {
  provisioner: convexRoomHost(
    {
      readUrl: () => dataServiceUrl({ NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL }),
      fetch: async (input, init) => fetch(input, init),
    },
    { callWithinMs: DATA_SERVICE_CALL_WITHIN_MS },
  ),
  randomUUID: () => crypto.randomUUID(),
};

/** Makes the id of each person a new room's roster adds. */
function newPersonId() {
  return createParticipantId(() => crypto.randomUUID());
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      'create_receipt_room',
      {
        title: 'Create SplitSmart receipt room',
        description: receiptRoomToolDescription,
        inputSchema: receiptSeedSchema,
        outputSchema: receiptRoomOutputSchema,
      },
      (seed, ctx) =>
        createReceiptRoom(
          roomDeps,
          new URL(ctx.http?.req?.url ?? 'https://split.detweiler.me').origin,
          seedUpdate(seed, newPersonId),
          toolRoute,
        ),
    );

    server.registerResource(
      'receipt-skill',
      SKILL_URI,
      { title: 'Receipt generation skill', mimeType: 'text/markdown' },
      async (uri) => ({
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: await readFile(
              path.join(process.cwd(), 'skills/receipt-generation/SKILL.md'),
              'utf8',
            ),
          },
        ],
      }),
    );
  },
  { serverInfo: { name: 'splitsmart', version: '0.1.0' } },
);

const guarded = guardMcp(handler, { clock: performance, readCapped, isRateLimited }, guardConfig);

export const maxDuration = 30;
export { guarded as GET, guarded as POST, guarded as DELETE };
