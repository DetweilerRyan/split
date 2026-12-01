import { TriangleAlert } from 'lucide-react';

/**
 * Says the text beside it couldn't be read as `what`, such as a website, so the person can see it
 * needs correcting. It goes after a value shown as written because it didn't decode.
 */
export function UnreadableNote({ what, id }: { readonly what: string; readonly id?: string }) {
  // The space keeps the note's words apart from the value's when they're read out together.
  return (
    <>
      {' '}
      <span id={id} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
        <TriangleAlert size={12} className="shrink-0" aria-hidden="true" />
        Can&apos;t read this {what}
      </span>
    </>
  );
}
