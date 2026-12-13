import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// The on-screen keyboard shrinks the room rather than covering it, where the browser lets it, such
// as Chrome on Android. A sheet as tall as the screen then ends above it, so the field being typed
// in stays in sight. Next merges this into the root layout's viewport key by key, so the root's
// width, scale and theme colour still apply.
export const viewport: Viewport = { interactiveWidget: 'resizes-content' };

export default function RoomLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
