// What every story acts on its page with, as its `userEvent`. It's Storybook's own, except that it
// taps or points at an element only once the app's tap guard would take a tap there, as a person
// waits to see a control before pressing it. docs/engineering/stories.md says how a story taps.

import type { StoryContext } from '@storybook/nextjs-vite';
import { instrument } from 'storybook/internal/instrumenter';
import { uninstrumentedUserEvent } from 'storybook/test';

import { whenTakesTaps } from '@/components/ui/tapGuard';
import type { Scheduler } from '@/utils/scheduler';

type UserEvent = StoryContext['userEvent'];
type Clock = Pick<Scheduler, 'after'>;

/**
 * How long an action waits for its element before it fails. It's far longer than the guard holds
 * anything a story shows, and a third of the time a story's test may take.
 */
const WAIT_MS = 5000;

/**
 * A `userEvent` for one story, whose every action that taps or points at an element waits, by
 * `clock`, until the element takes taps. One whose element doesn't within `WAIT_MS` rejects, naming
 * it, and isn't done. `pointer`, which takes more than one element, doesn't wait.
 *
 * The wait is part of the step the Interactions panel records, as `instrument` makes it. Around the
 * step, it would leave the panel's "Go forward" disabled: the panel looks for the next step as soon
 * as the last is done, and only then.
 */
export function storyUserEvent(clock: Clock): UserEvent {
  // Making one leaves a stand-in for the clipboard on the page. Nothing in a story reads the page's
  // own: only a composition root does, and a story passes its component a fake.
  const userEvent = waiting(uninstrumentedUserEvent.setup(), clock);
  return instrument({ userEvent }, { intercept: true }).userEvent;
}

/** `userEvent`, with each action that taps or points at an element waiting until it takes taps. */
function waiting(userEvent: UserEvent, clock: Clock): UserEvent {
  function onceTaken<On extends Element, Rest extends readonly unknown[]>(
    act: (element: On, ...rest: Rest) => Promise<void>,
  ) {
    return async (element: On, ...rest: Rest) => {
      await takesTaps(element, clock);
      await act(element, ...rest);
    };
  }
  return {
    ...userEvent,
    click: onceTaken(userEvent.click),
    dblClick: onceTaken(userEvent.dblClick),
    tripleClick: onceTaken(userEvent.tripleClick),
    hover: onceTaken(userEvent.hover),
    type: onceTaken(userEvent.type),
    selectOptions: onceTaken(userEvent.selectOptions),
    deselectOptions: onceTaken(userEvent.deselectOptions),
    upload: onceTaken(userEvent.upload),
  };
}

/** Resolves once `element` takes taps, or rejects if it doesn't within `WAIT_MS`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
async function takesTaps(element: Element, clock: Clock): Promise<void> {
  // Made before the wait, so its stack leads back to the story.
  const neverDid = new Error(
    `"${nameOf(element)}" took no tap within ${WAIT_MS} ms. Until then it was moving, hidden or covered.`,
  );
  await new Promise<void>((resolve, reject) => {
    const cancel = clock.after(WAIT_MS, () => reject(neverDid));
    void whenTakesTaps(element).finally(cancel).then(resolve, reject);
  });
}

/** What a person would call `element`: its label or its words, or its tag when it has neither. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function nameOf(element: Element): string {
  // A field's own text is what it holds, such as every option of a list, run together.
  const words = isField(element) ? labelOf(element) : element.textContent;
  const names = [element.ariaLabel, words.trim()];
  return names.find((name) => name !== null && name !== '') ?? `<${element.localName}>`;
}

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function isField(element: Element): element is Field {
  return element.matches('input, select, textarea');
}

/** The words of `field`'s `<label>`, which may hold the field itself, without the field's own. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element.
function labelOf(field: Field): string {
  const words = Array.from(field.labels ?? [], (label) => {
    const copy = label.ownerDocument.importNode(label, true);
    for (const held of copy.querySelectorAll('select, textarea')) held.remove();
    return copy.textContent.trim();
  });
  return words.join(' ');
}
