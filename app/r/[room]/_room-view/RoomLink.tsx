// A link between a room's pages (#404). The room provides how to follow one through
// `RoomLinkContext`, as the links sit several components below it.

import { type MouseEvent, type ReactNode, type Ref, createContext, use } from 'react';

/**
 * Shows the room's page at `href` without loading anything, so it works offline: the room is one
 * page to Next, which its layout shows, and each of its pages a view of it.
 */
export type FollowRoomLink = (href: string) => void;

/**
 * How a link between the room's pages is followed, which the room provides. With none, as in a
 * story, a link is an ordinary link, which the browser follows.
 */
export const RoomLinkContext = createContext<FollowRoomLink | null>(null);

type RoomLinkProps = {
  /** The address of one of the room's pages, from `src/domain/room/roomPath.ts`. */
  readonly href: string;
  readonly className?: string | undefined;
  readonly 'aria-label'?: string | undefined;
  readonly 'aria-current'?: 'true' | undefined;
  readonly children: ReactNode;
  readonly ref?: Ref<HTMLAnchorElement> | undefined;
};

/**
 * A link to another of the room's pages. A plain tap or click follows it in the room; one that asks
 * for a new tab or window, with a modifier key or the middle button, the browser follows, as any
 * link, and so do "Copy link" and a long press.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's `Ref` holds a mutable `current` the link's ref is written to, which a readonly type can't be.
export function RoomLink({ href, children, ...rest }: RoomLinkProps) {
  const follow = use(RoomLinkContext);
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React declares its events mutable; this only reads it and stops its default.
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (follow === null || !isPlainClick(event)) return;
    event.preventDefault();
    follow(href);
  }
  return (
    <a {...rest} href={href} onClick={onClick}>
      {children}
    </a>
  );
}

/** Whether a click asks to follow the link here, rather than in a new tab or window. */
function isPlainClick(
  event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
