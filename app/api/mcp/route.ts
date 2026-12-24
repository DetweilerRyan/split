import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { createMcpHandler } from 'mcp-handler';

import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { createParticipantId } from '@/domain/receipt/roomSnapshot';
import { createSessionUserId } from '@/domain/user/sessionUserId';
import { serverEnv } from '@/env';
import { seedUpdate } from '@/sync/seedCodec';

import { isRateLimited } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import { roomPassIssuer } from '../_room-pass/roomPassIssuer';
import { ServerNotSetUpError, convexRoomHost, isServerNotSetUp } from './_mcp-route/convexRoomHost';
import {
  type CreateReceiptRoomDeps,
  createReceiptRoom,
  receiptRoomOutputSchema,
  receiptRoomToolDescription,
} from './_mcp-route/createReceiptRoom';
import { type GuardMcpConfig, guardMcp } from './_mcp-route/mcpGuard';

const SKILL_URI = 'skill://receipt-generation/SKILL.md';

/**
 * How long the call to Convex may take. The route has `maxDuration`'s 30 s, so a call that times
 * out leaves time to answer, and the agent hears why.
 */
const CONVEX_CALL_TIMEOUT_MS = 8_000;

/** The guard's cap on a body, and its limit of 30 tool calls a minute for each client. */
const guardConfig: GuardMcpConfig = { maxBodyBytes: 64 * 1024, limit: 30, windowMs: 60_000 };

// The route is the composition root, so it reads the environment and the clock (#299). It reads
// the environment on each tool call, since `next build` runs without the secret. It names each
// variable in full, so Next inlines the deployment's address at build time, as it does in the
// browser, and both reach the same Convex deployment.
function env() {
  try {
    return serverEnv({
      ROOM_PASS_PRIVATE_KEY: process.env.ROOM_PASS_PRIVATE_KEY,
      NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
    });
  } catch (error) {
    throw new ServerNotSetUpError(error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  }
}

const passIssuer = roomPassIssuer({
  key: () => env().roomPassKey,
  now: () => Temporal.Now.instant().epochMilliseconds,
  subtle: crypto.subtle,
});

const roomDeps: CreateReceiptRoomDeps = {
  provisioner: {
    ...convexRoomHost({
      url: () => env().convexUrl,
      // A pass of the server's own for each room it makes, issued to nobody's browser.
      pass: (roomId) =>
        passIssuer.issue(
          roomId,
          createSessionUserId(() => crypto.randomUUID()),
        ),
      post: (url, init) => fetch(url, init),
      timeoutMs: CONVEX_CALL_TIMEOUT_MS,
    }),
    isNotSetUp: isServerNotSetUp,
  },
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
