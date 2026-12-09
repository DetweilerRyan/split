// The address the app is served from. This is the only module that names `location`, as
// docs/engineering/components.md asks of a browser API.
import { useSyncExternalStore } from 'react';

/** The origin never changes while the page is open, so there's nothing to subscribe to. */
function subscribe() {
  return () => undefined;
}

function origin(): string | null {
  return location.origin;
}

/** The server has no page address, so it renders with none. */
function serverOrigin(): string | null {
  return null;
}

/**
 * The origin of the deployment serving this page, such as `https://split.example`, or `null`
 * while rendering on the server. A preview's own address keeps a shared link on that preview, whose
 * rooms are in a separate Liveblocks project.
 */
export function useSiteOrigin(): string | null {
  return useSyncExternalStore(subscribe, origin, serverOrigin);
}
