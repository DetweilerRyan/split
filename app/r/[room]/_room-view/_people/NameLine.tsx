import { ShownName } from '../ShownName';
import type { SameNameAdvice, Whom } from './peopleNames';

type NameLineProps = {
  readonly id: string;
  /** Why the name was refused, which the line says in place of any advice, or `null`. */
  readonly refused: string | null;
  /**
   * The name another phone gave the person while theirs was being typed over, which the line says
   * in place of any advice, or `null`.
   */
  readonly renamedTo?: string | null;
  /** What the name typed would do to how people are shown, or `null` when it's no one else's. */
  readonly advice: SameNameAdvice | null;
  /** Whom the advice is about, which words it: "You'll" or "They'll". */
  readonly whom: Whom;
};

/**
 * The line kept under a name field on the people pages, two lines tall even when empty, so nothing
 * it says moves anything as it appears. It says a refusal when there is one; otherwise a note of a
 * rename made on another phone while the name was typed over; otherwise, while the name typed is
 * someone else's, the #401 advice: how the person will be shown, and that an initial helps. It's a polite live region, so a screen reader hears either as it
 * appears, and it's always there, so the region sees each change.
 */
export function NameLine({ id, refused, renamedTo = null, advice, whom }: NameLineProps) {
  const note =
    renamedTo === null
      ? null
      : `Renamed to “${renamedTo}” on another phone. Saving replaces it with yours.`;
  return (
    <p
      id={id}
      aria-live="polite"
      className={`mt-1.5 min-h-10 text-[13px] leading-5 break-words ${refused === null ? 'text-slate-700' : 'font-semibold text-rose-700'}`}
    >
      {refused ?? note ?? (advice !== null && <Advice advice={advice} whom={whom} />)}
    </p>
  );
}

/** The advice itself, worded for `whom`. */
function Advice({ advice, whom }: { readonly advice: SameNameAdvice; readonly whom: Whom }) {
  const initial = `${advice.name} M.`;
  const subject = whom === 'you' ? 'You’ll' : 'They’ll';
  return advice.kind === 'numbered' ? (
    <>
      {subject} show as{' '}
      <strong className="font-bold text-slate-900">
        <ShownName person={advice} />
      </strong>
      . An initial, like “{initial}”, helps.
    </>
  ) : (
    <>
      {subject} show as <strong className="font-bold text-slate-900">{advice.name}</strong>, and the{' '}
      {advice.other.name} already here as{' '}
      <strong className="font-bold text-slate-900">
        <ShownName person={advice.other} />
      </strong>
      . An initial, like “{initial}”, helps.
    </>
  );
}
