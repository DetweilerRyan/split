import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import McpServerAddress from './McpServerAddress';

describe('McpServerAddress', () => {
  it("gives the MCP server's address on the site's origin", async () => {
    const screen = await render(
      <code>
        <McpServerAddress origin="https://split.example" />
      </code>,
    );

    expect(screen.container.textContent).toBe('https://split.example/api/mcp');
  });

  it("gives the address on the page's own origin by default", async () => {
    const screen = await render(
      <code>
        <McpServerAddress />
      </code>,
    );

    expect(screen.container.textContent).toBe(`${window.location.origin}/api/mcp`);
  });
});
