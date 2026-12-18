import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { AddSomeonePage } from './AddSomeonePage';
import { connectionFor, fivePeople } from './people.testing';

/** How long a refusal stays empty before it's said again, as a test sets it. */
const REFUSAL_GAP_MS = 100;

async function renderPage() {
  const handlers = { onCancel: vi.fn(), onAdd: vi.fn() };
  const scheduler = fakeScheduler();
  const screen = await render(
    <AddSomeonePage
      participants={fivePeople}
      scheduler={scheduler}
      refusalGapMs={REFUSAL_GAP_MS}
      connection={connectionFor(fakeScheduler())}
      {...handlers}
    />,
  );
  return { screen, scheduler, ...handlers, field: screen.getByRole('textbox', { name: 'Name' }) };
}

describe('AddSomeonePage', () => {
  it('focuses the name’s field as it opens', async () => {
    const { field } = await renderPage();
    await expect.element(field).toHaveFocus();
  });

  it('adds someone with the name typed, trimmed, on Add', async () => {
    const { screen, field, onAdd } = await renderPage();
    await userEvent.fill(field, ' Priya ');
    await userEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('Priya');
  });

  it('advises how someone added with a name on the bill will show, and adds them in one tap', async () => {
    const { screen, field, onAdd } = await renderPage();
    await userEvent.fill(field, 'Bob');
    await expect
      .element(field)
      .toHaveAccessibleDescription('They’ll show as Bob 3. An initial, like “Bob M.”, helps.');
    await userEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('Bob');
  });

  it('refuses an empty name, saying why beside the field', async () => {
    const { screen, field, scheduler, onAdd } = await renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
    scheduler.advance(REFUSAL_GAP_MS);
    await expect
      .element(field)
      .toHaveAccessibleDescription("There's no name yet. Type a name to add them.");
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('leaves without adding on Cancel', async () => {
    const { screen, field, onCancel, onAdd } = await renderPage();
    await userEvent.fill(field, 'Priya');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onAdd).not.toHaveBeenCalled();
  });
});
