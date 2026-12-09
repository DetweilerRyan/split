'use client';

type McpServerAddressProps = {
  /** The site's origin, `window.location.origin` when it's left out. */
  readonly origin?: string | undefined;
};

/** The MCP server's address on the site the page was opened from, such as a preview's. */
export default function McpServerAddress({
  origin = window.location.origin,
}: McpServerAddressProps) {
  return <>{origin}/api/mcp</>;
}
