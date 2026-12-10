import { EllipsisVertical } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';

/** An action the menu lists: what it's called, a line saying more, and what it does. */
export type MenuAction = {
  readonly key: string;
  readonly label: string;
  /** A second line under the label, such as what the action opens, read after it as its name. */
  readonly hint?: string | undefined;
  /** Its icon, drawn at 16px and hidden from screen readers. */
  readonly icon: ReactNode;
  readonly onSelect: () => void;
};

type MoreMenuProps = {
  readonly actions: readonly MenuAction[];
};

/** Which item takes focus as the menu opens: the first, or the last from the up arrow. */
type OpenAt = 'first' | 'last';

/** The index the arrow, Home or End key moves focus to from `current`, wrapping at the ends. */
function nextIndex(key: string, current: number, count: number): number | null {
  switch (key) {
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * A vertical-ellipsis (⋮) button that opens a menu of actions, as the WAI-ARIA menu button pattern
 * describes. Opening focuses the first item, or the last from the up arrow; the arrows, Home and
 * End move between items. Escape, choosing an item, or a tap outside closes it, and Escape and
 * choosing return focus to the button. Tab closes it and moves on.
 */
export function MoreMenu({ actions }: MoreMenuProps) {
  const [openAt, setOpenAt] = useState<OpenAt | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const menuId = `${id}-menu`;
  const open = openAt !== null;

  /** The menu's items, in order, which arrow keys move between. */
  function menuItems() {
    return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  useEffect(() => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (openAt !== null) items[openAt === 'first' ? 0 : items.length - 1]?.focus();
  }, [openAt]);

  function close() {
    setOpenAt(null);
  }

  function closeToButton() {
    setOpenAt(null);
    buttonRef.current?.focus();
  }

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpenAt(event.key === 'ArrowDown' ? 'first' : 'last');
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeToButton();
      return;
    }
    if (event.key === 'Tab') {
      close();
      return;
    }
    const items = menuItems();
    const current = items.findIndex((item) => item === event.target);
    const next = nextIndex(event.key, current, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  }

  function choose(onSelect: () => void) {
    closeToButton();
    onSelect();
  }

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={`grid size-10 place-items-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 ${open ? 'bg-slate-100' : ''}`}
        onClick={() => (open ? close() : setOpenAt('first'))}
        onKeyDown={onButtonKeyDown}
      >
        <EllipsisVertical size={18} aria-hidden="true" />
      </button>
      {open && (
        <>
          {/* Catches a tap anywhere outside the menu, which closes it. Escape does the same from
              the keyboard, so this needs no role or key handler of its own. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- A backdrop for pointer taps only; the menu handles Escape. */}
          <div aria-hidden="true" className="fixed inset-0 z-30" onClick={close} />
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="More actions"
            tabIndex={-1}
            className="absolute top-full right-0 z-40 mt-2 flex w-59 flex-col rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_32px_rgb(15_23_42/0.18)]"
            onKeyDown={onMenuKeyDown}
          >
            {actions.map((action) => (
              <MenuItem key={action.key} action={action} onChoose={() => choose(action.onSelect)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({
  action,
  onChoose,
}: {
  readonly action: MenuAction;
  readonly onChoose: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className="flex min-h-11 items-center gap-2.5 rounded-[10px] px-2.5 py-1 text-left text-slate-900 outline-none hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:ring-2 focus-visible:ring-indigo-500"
      onClick={onChoose}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
        {action.icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-bold">{action.label}</span>
        {action.hint !== undefined && (
          <span className="truncate text-xs text-slate-600">{action.hint}</span>
        )}
      </span>
    </button>
  );
}
