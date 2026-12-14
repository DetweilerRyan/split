import { Sheet } from '@/components/ui/Sheet';
import type { Participant } from '@/domain/receipt/roomSnapshot';

/** The sheet asking whether the person joining is `person`: up, or on its way out. */
export type Asking = { readonly person: Participant; readonly open: boolean };

/** A ref to what can take focus, such as the name field's. */
type FocusTarget = { readonly current: { readonly focus: () => void } | null };

type IsThatYouSheetProps = {
  /** The person on the receipt with the name that was typed. */
  readonly person: Participant;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** Joins as `person`. The sheet then closes. */
  readonly onYes: () => void;
  /** Says the person joining is someone else with the same name. The sheet then closes. */
  readonly onDifferentPerson: () => void;
  /** Where focus goes when the sheet closes, instead of back to Join. */
  readonly focusOnClose: FocusTarget | undefined;
};

/**
 * Asked when Join is tapped with a name already on the receipt: whether the person joining is the
 * one with that name. "Yes" joins as them; "No" says they're someone else, to be told apart. It has
 * nothing to apply, so it closes with ✕ too, leaving the typed name as it was.
 */
export function IsThatYouSheet({
  person,
  open,
  onClose,
  onGone,
  onYes,
  onDifferentPerson,
  focusOnClose,
}: IsThatYouSheetProps) {
  return (
    <Sheet
      title={`There's already a ${person.name} on this receipt. Is that you?`}
      applies="nothing"
      open={open}
      onClose={onClose}
      onGone={onGone}
      focusOnClose={focusOnClose}
    >
      {({ close }) => (
        <div className="flex flex-col gap-3 pt-2">
          <button
            type="button"
            className="min-h-12 rounded-[14px] bg-slate-900 px-4 text-[15px] font-extrabold text-white hover:bg-slate-800"
            onClick={() => {
              onYes();
              close();
            }}
          >
            Yes, join as {person.name}
          </button>
          <button
            type="button"
            className="min-h-12 rounded-[14px] border border-slate-300 bg-white px-4 text-[15px] font-extrabold text-slate-900 hover:bg-slate-50"
            onClick={() => {
              onDifferentPerson();
              close();
            }}
          >
            No, I'm a different {person.name}
          </button>
        </div>
      )}
    </Sheet>
  );
}
