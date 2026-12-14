import { Sheet } from '@/components/ui/Sheet';
import { type Participant, shownName } from '@/domain/receipt/roomSnapshot';
import { SameNameAdvice } from '../SameNameAdvice';

/** The sheet asking whether the person joining is `person`: up, or on its way out. */
export type Asking = {
  readonly person: Participant;
  /** Who they'd join as instead, as another person with that name. */
  readonly another: Pick<Participant, 'name' | 'number'>;
  readonly open: boolean;
};

/** A ref to what can take focus, such as the name field's. */
type FocusTarget = { readonly current: { readonly focus: () => void } | null };

type IsThatYouSheetProps = {
  /** The person on the receipt shown by the name that was typed. */
  readonly person: Participant;
  /** Who joining as someone else makes them: the name they'd join with, and their number. */
  readonly another: Pick<Participant, 'name' | 'number'>;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** Joins as `person`. The sheet then closes. */
  readonly onYes: () => void;
  /** Joins as another person with the name, `another`. The sheet then closes. */
  readonly onJoinAsAnother: () => void;
  /** Where focus goes when the sheet closes, such as the name field, so the name can change. */
  readonly focusOnClose: FocusTarget;
};

/**
 * Asked when Join is tapped with a name already on the receipt: whether the person joining is the
 * one with that name. It says what they'd be shown as if they're someone else, such as "Bob 2", and
 * advises adding an initial. "Yes" joins as them; "No" joins at once as another person with the
 * name. It has nothing to apply, so it closes with ✕ too, leaving the typed name as it was and
 * focus in its field, to change it.
 */
export function IsThatYouSheet({
  person,
  another,
  open,
  onClose,
  onGone,
  onYes,
  onJoinAsAnother,
  focusOnClose,
}: IsThatYouSheetProps) {
  return (
    <Sheet
      title={`There's already a ${shownName(person)} on this receipt. Is that you?`}
      applies="nothing"
      open={open}
      onClose={onClose}
      onGone={onGone}
      focusOnClose={focusOnClose}
    >
      {({ close }) => (
        <div className="flex flex-col gap-3 pt-1">
          <SameNameAdvice another={another} />
          <div className="flex flex-col gap-3 pt-1">
            <button
              type="button"
              className="min-h-12 rounded-[14px] bg-slate-900 px-4 py-2.5 text-[15px] font-extrabold break-words text-white hover:bg-slate-800"
              onClick={() => {
                onYes();
                close();
              }}
            >
              Yes, I'm that {shownName(person)}
            </button>
            <button
              type="button"
              className="min-h-12 rounded-[14px] border border-slate-300 bg-white px-4 py-2.5 text-[15px] font-extrabold break-words text-slate-900 hover:bg-slate-50"
              onClick={() => {
                onJoinAsAnother();
                close();
              }}
            >
              No, join as another {another.name}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
