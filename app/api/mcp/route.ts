import { createMcpHandler } from 'mcp-handler';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { receiptSeedSchema } from '@/domain/receipt/receiptSeed';
import { guardMcp } from './_mcp-route/mcpGuard';
import { createReceiptRoom, receiptRoomOutputSchema } from './_mcp-route/createReceiptRoom';
import { liveblocksRoomProvisioner, sharedLiveblocksClient } from '../_liveblocks/liveblocks';

const SKILL_URI = 'skill://receipt-generation/SKILL.md';

const provisioner = liveblocksRoomProvisioner(sharedLiveblocksClient);

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      'create_receipt_room',
      {
        title: 'Create SplitSmart receipt room',
        description:
          'Create a live SplitSmart room holding an extracted restaurant receipt, and return its shareable link. Follow the field descriptions strictly: unroll multi-quantity lines into 1x items, enter tax, service charges and discounts as items so they add up to the printed total, never add subtotal lines or VAT already in the prices as items, and apply defaults (0 tips and bankUsd, [] roster) instead of asking for optional metadata. Anyone with the link can open and edit the room.',
        inputSchema: receiptSeedSchema,
        outputSchema: receiptRoomOutputSchema,
      },
      (seed, ctx) =>
        createReceiptRoom(
          provisioner,
          () => crypto.randomUUID(),
          new URL(ctx.http?.req?.url ?? 'https://split.detweiler.me').origin,
          seed,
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

const guarded = guardMcp(handler);

export const maxDuration = 30;
export { guarded as GET, guarded as POST, guarded as DELETE };
