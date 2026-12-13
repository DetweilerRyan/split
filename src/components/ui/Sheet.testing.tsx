import { useState, type ComponentProps } from 'react';
import { Sheet } from './Sheet';

type SheetProps = ComponentProps<typeof Sheet>;

/**
 * A sheet that's open when it renders, and that its caller closes and unmounts as `Sheet` asks: it
 * sets `open` to `false` on `onClose`, and stops rendering it on `onGone`. The spies it's given
 * see both calls.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `Sheet`'s own props, which carry a render function, as `Sheet`'s own suppression says.
export function CallerOfSheet({ onClose, onGone, ...props }: Omit<SheetProps, 'open'>) {
  const [state, setState] = useState<'open' | 'leaving' | 'gone'>('open');
  if (state === 'gone') return null;
  return (
    <Sheet
      {...props}
      open={state === 'open'}
      onClose={() => {
        onClose();
        setState('leaving');
      }}
      onGone={() => {
        onGone();
        setState('gone');
      }}
    />
  );
}
