import { useState, type ComponentProps } from 'react';

import { Sheet } from './Sheet';

type SheetProps = ComponentProps<typeof Sheet>;

/** What a caller of a sheet tells it. */
type Spies = { readonly onClose: () => void; readonly onGone: () => void };

/**
 * Holds a sheet's state as `Sheet` asks a caller to: up when it first renders, leaving once the
 * person closes it, and gone once it's out of sight. Pass the result's `open`, `onClose` and
 * `onGone` to the sheet, and render it only while `shown`. `spies` see both calls.
 */
export function useSheetCaller(spies: Spies) {
  const [state, setState] = useState<'open' | 'leaving' | 'gone'>('open');
  return {
    shown: state !== 'gone',
    open: state === 'open',
    onClose: () => {
      spies.onClose();
      setState('leaving');
    },
    onGone: () => {
      spies.onGone();
      setState('gone');
    },
  };
}

/** A sheet held by `useSheetCaller`: up when it renders, and gone once the person closes it. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `Sheet`'s own props, which carry a render function, as `Sheet`'s own suppression says.
export function CallerOfSheet(props: Omit<SheetProps, 'open'>) {
  const caller = useSheetCaller(props);
  if (!caller.shown) return null;
  return <Sheet {...props} open={caller.open} onClose={caller.onClose} onGone={caller.onGone} />;
}
