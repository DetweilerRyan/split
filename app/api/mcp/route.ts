import { createMcpHandler } from 'mcp-handler';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { guardMcp } from './_mcp-route/mcpGuard';
import {
  type RoomHost,
  createReceiptRoom,
  receiptRoomOutputSchema,
} from './_mcp-route/createReceiptRoom';
import {
  isServerNotSetUp,
  keepClientOnFirstUse,
  liveblocksRoomProvisioner,
} from '../_liveblocks/liveblocks';
import { isRateLimited, normalizeIp } from '../_request-limits/rateLimit';
import { readCapped } from '../_request-limits/readCapped';
import { serverEnv } from '@/env';
import { seedUpdate } from '@/sync/seedCodec';

const SKILL_URI = 'skill://receipt-generation/SKILL.md';

// The route is the composition root, so it reads the environment and the clock (#299). It reads
// the environment on the first tool call, since `next build` runs without the secret. It names each
// variable in full, so Next inlines the base URL at build time, as it does in the browser, and both
// reach the same Liveblocks server.
const provisioner: RoomHost = {
  ...liveblocksRoomProvisioner(
    keepClientOnFirstUse(() =>
      serverEnv({
        LIVEBLOCKS_SECRET_KEY: process.env.LIVEBLOCKS_SECRET_KEY,
        NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL,
      }),
    ),
  ),
  isNotSetUp: isServerNotSetUp,
};

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      'create_receipt_room',
      {
        title: 'Create SplitSmart receipt room',
        description:
          'Create a live SplitSmart room holding an extracted restaurant receipt, and return its shareable link. Follow the field descriptions strictly: unroll multi-quantity lines into 1x items, enter discounts as items, give tax and service charges in tax and serviceCharge rather than as items, never negative (a refund or reversal is a negative item), so the items, tax and serviceCharge add up to the printed total, never add subtotal lines or VAT already in the prices as items, and apply defaults (0 tips and bankUsd, [] roster) instead of asking for optional metadata. Anyone with the link can open and edit the room.',
        inputSchema: receiptSeedSchema,
        outputSchema: receiptRoomOutputSchema,
      },
      (seed, ctx) =>
        createReceiptRoom(
          provisioner,
          () => crypto.randomUUID(),
          new URL(ctx.http?.req?.url ?? 'https://split.detweiler.me').origin,
          seedUpdate(seed),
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

const guarded = guardMcp(handler, {
  clock: performance,
  readCapped,
  normalizeIp,
  isRateLimited,
});

export const maxDuration = 30;
export { guarded as GET, guarded as POST, guarded as DELETE };
