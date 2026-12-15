// The one module that imports the MCP client SDK, so replacing it changes only this file.

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

import type { ReadonlyURL } from '../../src/utils/types/readonlyURL';

export type McpSession = Pick<Client, 'callTool' | 'close'>;
export type ToolResult = Awaited<ReturnType<Client['callTool']>>;

export async function connectToMcpServer(endpoint: ReadonlyURL): Promise<McpSession> {
  const client = new Client({ name: 'splitsmart-e2e', version: '1.0.0' });
  // The transport takes a mutable URL, so it gets a copy.
  await client.connect(new StreamableHTTPClientTransport(new URL(endpoint.href)));
  return client;
}
