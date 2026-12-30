import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { createMcpHandler } from 'mcp-handler';

import { createParticipantId } from '@/domain/receipt/participantId';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { serverEnv } from '@/env';
import { seedUpdate } from '@/sync/seedCodec';

import {
  isServerNotSetUp,
  keepClientOnFirstUse,
  liveblocksRoomProvisioner,
} from '../_liveblocks/liveblocks';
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
 * How long one Liveblocks call may take. The route has `maxDuration`'s 30 s: three calls that each
 * time out still leave time to answer, so a failed write deletes its room and the agent hears why.
 */
const LIVEBLOCKS_CALL_TIMEOUT_MS = 8_000;

/** The guard's cap on a body, and its limit of 30 tool calls a minute for each client. */
const guardConfig: GuardMcpConfig = { maxBodyBytes: 64 * 1024, limit: 30, windowMs: 60_000 };

// The route is the composition root, so it reads the environment and the clock (#299). It reads
// the environment on the first tool call, since `next build` runs without the secret. It names each
// variable in full, so Next inlines the base URL at build time, as it does in the browser, and both
// reach the same Liveblocks server.
const roomDeps: CreateReceiptRoomDeps = {
  provisioner: {
    ...liveblocksRoomProvisioner(
      keepClientOnFirstUse(() =>
        serverEnv({
          LIVEBLOCKS_SECRET_KEY: process.env.LIVEBLOCKS_SECRET_KEY,
          NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
        }),
      ),
      LIVEBLOCKS_CALL_TIMEOUT_MS,
    ),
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
