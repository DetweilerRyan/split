/** A room link: an optional scheme, the host, `/r/`, the room's segment, and anything after it. */
const roomLinkPattern = /^(?:[a-z][\d+.a-z-]*:\/\/)?([^#/?]+)\/r\/([^#/?]+)(.*)$/iu;

/** How much of the room's segment the short link keeps. */
const KEPT = 8;

/**
 * `url`, a room's link, short enough to read at a glance: the host without its scheme, `/r/`, then
 * the first characters of the room's segment and "…" when there's more. A link that isn't a room
 * link shows whole, without its scheme, for the field's ellipsis to cut.
 */
export function shortRoomLink(url: string): string {
  const match = roomLinkPattern.exec(url);
  if (match === null) return url.replace(/^[a-z][\d+.a-z-]*:\/\//iu, '');
  const [, host = '', segment = '', rest = ''] = match;
  const cut = segment.length > KEPT || rest !== '';
  return `${host}/r/${segment.slice(0, KEPT)}${cut ? '…' : ''}`;
}
