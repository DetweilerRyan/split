import { expect, it, onTestFinished, vi } from 'vitest';
import { z } from 'zod';

import { guardTaps } from '@/components/ui/tapGuard.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { storyUserEvent } from './storyUserEvent';

/** A page guarded as a story's is, on a clock the test moves on, and the `userEvent` its story has. */
function story() {
  const clock = fakeScheduler();
  const { settled } = guardTaps(clock);
  return { clock, settled, userEvent: storyUserEvent(clock) };
}

/** Shows `element` on the page until the test finishes. */
function show<Shown extends HTMLElement>(element: Shown): Shown {
  document.body.append(element);
  onTestFinished(() => element.remove());
  return element;
}

/** Shows a button on the page, and listens for its clicks. */
function showButton(name: string) {
  const button = document.createElement('button');
  button.textContent = name;
  const onClick = vi.fn();
  button.addEventListener('click', onClick);
  return { button: show(button), onClick };
}

/** Shows a list to choose from, of `options`. */
function showList(...options: readonly string[]) {
  const list = document.createElement('select');
  list.append(...options.map((option) => new Option(option)));
  return show(list);
}

/** Shows a list whose one option, "Euro", is chosen and can be let go. */
function showListOfSeveral() {
  const list = showList('Euro');
  list.multiple = true;
  list.value = 'Euro';
  return list;
}

/** Shows a field to fill in, of `type`. */
function showField(type: string) {
  const field = document.createElement('input');
  field.type = type;
  return show(field);
}

/** Puts `field` in a `<label>` that starts with `words`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM element, which it moves.
function label(words: string, field: HTMLElement) {
  const around = document.createElement('label');
  around.append(words, field);
  show(around);
}

/** Opens a dialog with nothing in it, so no control behind it takes a tap. */
function openDialog() {
  show(document.createElement('dialog')).showModal();
}

/** Where Storybook keeps each story's steps, for the Interactions panel's buttons to move through. */
const RECORD = '__STORYBOOK_ADDON_INTERACTIONS_INSTRUMENTER_STATE__';

/** It's `undefined` until a first step. */
const recordSchema = z
  .record(
    z.string(),
    z.object({ calls: z.array(z.object({ method: z.string(), status: z.string() })) }),
  )
  .optional();

/** The steps Storybook has recorded of `story`, each with how it's going. */
function stepsOf(story: string) {
  const record = recordSchema.parse(Reflect.get(window.parent, RECORD));
  return record?.[story]?.calls ?? [];
}

it('taps a button that has just appeared once it takes taps, and not before', async () => {
  const { clock, settled, userEvent } = story();
  const { button, onClick } = showButton('Save');
  const tapped = userEvent.click(button);
  await settled();
  clock.advance(499);
  await settled();
  expect(onClick).not.toHaveBeenCalled();
  clock.advance(1);
  await tapped;
  expect(onClick).toHaveBeenCalledOnce();
});

type UserEvent = ReturnType<typeof storyUserEvent>;

it.each([
  ['dblClick', (user: UserEvent) => user.dblClick(showButton('Save').button)],
  ['tripleClick', (user: UserEvent) => user.tripleClick(showButton('Save').button)],
  ['hover', (user: UserEvent) => user.hover(showButton('Save').button)],
  ['type', (user: UserEvent) => user.type(showField('text'), 'Ana')],
  ['selectOptions', (user: UserEvent) => user.selectOptions(showList('Euro'), 'Euro')],
  ['deselectOptions', (user: UserEvent) => user.deselectOptions(showListOfSeveral(), 'Euro')],
  ['upload', (user: UserEvent) => user.upload(showField('file'), new File([], 'receipt.jpg'))],
])('points at nothing in %s until it takes taps', async (_, act) => {
  const { clock, settled, userEvent } = story();
  const onPoint = vi.fn();
  // The browser points at whatever appears under its own mouse. Only a script's isn't trusted.
  function hear({ isTrusted }: { readonly isTrusted: boolean }) {
    if (!isTrusted) onPoint();
  }
  document.addEventListener('pointerover', hear);
  onTestFinished(() => document.removeEventListener('pointerover', hear));
  const acted = act(userEvent);
  await settled();
  clock.advance(499);
  await settled();
  expect(onPoint).not.toHaveBeenCalled();
  clock.advance(1);
  await acted;
  expect(onPoint).toHaveBeenCalled();
});

it('has Storybook record a tap as a step under way while it waits', async () => {
  const { clock, settled, userEvent } = story();
  // Storybook files a step under its story, which it reads from here when no story is open.
  const button = Object.assign(showButton('Save').button, { __storyId__: 'a-tap' });
  const tapped = userEvent.click(button);
  expect(stepsOf('a-tap')).toStrictEqual([{ method: 'click', status: 'active' }]);
  await settled();
  clock.advance(500);
  await tapped;
  expect(stepsOf('a-tap')).toStrictEqual([{ method: 'click', status: 'done' }]);
});

it('fails, naming what it was to tap, when that takes no tap for 5 seconds', async () => {
  const { button, onClick } = showButton('Save');
  openDialog();
  const { clock, userEvent } = story();
  const tapped = userEvent.click(button);
  const failed = expect(tapped).rejects.toThrow(
    '"Save" took no tap within 5000 ms. Until then it was moving, hidden or covered.',
  );
  clock.advance(5000);
  await failed;
  expect(onClick).not.toHaveBeenCalled();
});

it('names a field by its label, without the options of a list inside it', async () => {
  const list = showList('US Dollar', 'Euro');
  label('Currency ', list);
  openDialog();
  const { clock, userEvent } = story();
  const failed = expect(userEvent.selectOptions(list, 'Euro')).rejects.toThrow(
    '"Currency" took no tap within 5000 ms.',
  );
  clock.advance(5000);
  await failed;
});

it('names a field with no label by its tag, not by what it holds', async () => {
  const list = showList('US Dollar', 'Euro');
  openDialog();
  const { clock, userEvent } = story();
  const failed = expect(userEvent.selectOptions(list, 'Euro')).rejects.toThrow(
    '"<select>" took no tap within 5000 ms.',
  );
  clock.advance(5000);
  await failed;
});
