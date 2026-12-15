import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { IdentityModal } from './IdentityModal';

const alex = { id: personIdFor('alex'), name: 'Alex', number: null, colorIdx: 0 } as const;
const sam = { id: personIdFor('sam'), name: 'Sam', number: null, colorIdx: 1 } as const;
/** How long the refusal stays empty before it's said, as a test sets it. */
const REFUSAL_GAP_MS = 100;

async function renderModal(props: Partial<Parameters<typeof IdentityModal>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onSelect: vi.fn(), onAdd: vi.fn(), onRemove: vi.fn() };
  // It stands still until a test lets the refusal's gap pass.
  const scheduler = fakeScheduler();
  const onGone = vi.fn();
  /** The sheet listing `participants`, with the same handlers each time. */
  function modalOf(participants: Parameters<typeof IdentityModal>[0]['participants']) {
    return (
      <IdentityModal
        participants={participants}
        activeId={null}
        open
        onGone={onGone}
        {...handlers}
        scheduler={scheduler}
        refusalGapMs={REFUSAL_GAP_MS}
        {...props}
      />
    );
  }
  // The sheet rises into view by scrolling. A tap before the rise ends can land on what has moved
  // under the finger by the time it lifts, as it did in WebKit under load, so wait for it to end.
  // `scrollend` doesn't bubble, so it's heard on its way down to the sheet.
  const risen = new Promise((resolve) => {
    document.addEventListener('scrollend', resolve, { capture: true, once: true });
  });
  const screen = await render(modalOf([alex, sam]));
  await risen;
  return {
    screen,
    scheduler,
    ...handlers,
    gapPasses: () => scheduler.advance(REFUSAL_GAP_MS),
    /** Lists `participants` now, as the room does when someone joins or is removed. */
    show: (participants: Parameters<typeof IdentityModal>[0]['participants']) =>
      screen.rerender(modalOf(participants)),
  };
}

describe('IdentityModal', () => {
  it('asks who you are and lists everyone on the bill', async () => {
    const { screen } = await renderModal();
    const dialog = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole('button', { name: 'Alex', exact: true })).toBeVisible();
    await expect.element(dialog.getByRole('button', { name: 'Sam', exact: true })).toBeVisible();
  });

  it('selects the person you pick, then closes', async () => {
    const { screen, onSelect, onClose } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Sam', exact: true }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(sam.id);
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });

  it('adds the name you type and clears the field, then closes', async () => {
    const { screen, onAdd, onClose } = await renderModal();
    const field = screen.getByRole('textbox', { name: 'Your name' });
    await userEvent.fill(field, 'Jamie');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('Jamie');
    await expect.element(field).toHaveValue('');
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });

  describe('joining with a name someone on the bill is shown by', () => {
    async function joinAs(name: string) {
      const modal = await renderModal();
      await userEvent.fill(modal.screen.getByRole('textbox', { name: 'Your name' }), name);
      await userEvent.click(modal.screen.getByRole('button', { name: 'Join' }));
      return modal;
    }

    it('asks whether it is them, with focus on the question, and says what you would show as', async () => {
      const { screen, onAdd, onClose } = await joinAs('sam');
      const question = screen.getByRole('group', {
        name: "There's already a Sam on this receipt. Is that you?",
      });
      await expect
        .element(screen.getByText("There's already a Sam on this receipt. Is that you?"))
        .toHaveFocus();
      await expect
        .element(question.getByText(/^If you're someone else/))
        .toHaveTextContent("If you're someone else, you'll show as sam 2.");
      expect(onAdd).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('picks them on yes, then closes', async () => {
      const { screen, onSelect, onAdd, onClose } = await joinAs('Sam');
      await userEvent.click(screen.getByRole('button', { name: "Yes, I'm that Sam" }));
      expect(onSelect).toHaveBeenCalledExactlyOnceWith(sam.id);
      expect(onAdd).not.toHaveBeenCalled();
      await expect.poll(() => onClose.mock.calls.length).toBe(1);
    });

    it('adds another person with the name, as typed, on no, then closes', async () => {
      const { screen, onSelect, onAdd, onClose } = await joinAs('sam');
      await userEvent.click(screen.getByRole('button', { name: 'No, join as another sam' }));
      expect(onAdd).toHaveBeenCalledExactlyOnceWith('sam');
      expect(onSelect).not.toHaveBeenCalled();
      await expect.poll(() => onClose.mock.calls.length).toBe(1);
    });

    it('says what you would show as again when someone else with the name joins while it asks', async () => {
      const { screen, show, onAdd } = await joinAs('Sam');
      const secondSam = { ...sam, id: personIdFor('second sam'), number: 2, colorIdx: 2 };
      await show([alex, sam, secondSam]);
      const question = screen.getByRole('group');
      await expect
        .element(question.getByText(/^If you're someone else/))
        .toHaveTextContent("If you're someone else, you'll show as Sam 3.");
      await userEvent.click(question.getByRole('button', { name: 'No, join as another Sam' }));
      expect(onAdd).toHaveBeenCalledExactlyOnceWith('Sam');
    });

    it('adds another Sam on no after "Sam 2" was typed, even once the first Sam is removed', async () => {
      const secondSam = { ...sam, id: personIdFor('second sam'), number: 2, colorIdx: 2 };
      const { screen, show, onAdd } = await renderModal();
      await show([alex, sam, secondSam]);
      await userEvent.fill(screen.getByRole('textbox', { name: 'Your name' }), 'Sam 2');
      await userEvent.click(screen.getByRole('button', { name: 'Join' }));
      await show([alex, { ...secondSam, number: null }]);
      const question = screen.getByRole('group');
      await expect
        .element(question.getByText(/^If you're someone else/))
        .toHaveTextContent("If you're someone else, you'll show as Sam 2.");
      await userEvent.click(question.getByRole('button', { name: 'No, join as another Sam' }));
      expect(onAdd).toHaveBeenCalledExactlyOnceWith('Sam');
    });

    it('stops asking, moving focus to the field, when the person it asks about is removed', async () => {
      const { screen, show } = await joinAs('Sam');
      await show([alex]);
      await expect.element(screen.getByRole('group')).not.toBeInTheDocument();
      await expect.element(screen.getByRole('textbox', { name: 'Your name' })).toHaveFocus();
    });

    it('stops asking once you change the name', async () => {
      const { screen } = await joinAs('Sam');
      await userEvent.type(screen.getByRole('textbox', { name: 'Your name' }), ' M.');
      await expect.element(screen.getByRole('group')).not.toBeInTheDocument();
    });
  });

  it('shows a person after the first with a name by their name and number', async () => {
    const secondSam = { ...sam, id: personIdFor('second sam'), number: 2, colorIdx: 2 };
    const { screen } = await renderModal({ participants: [alex, sam, secondSam] });
    await expect
      .element(screen.getByRole('button', { name: 'Sam 2', exact: true }))
      .toHaveTextContent('Sam 2');
    await expect.element(screen.getByRole('button', { name: 'Remove Sam 2' })).toBeVisible();
  });

  it.each([
    ['blank', '   ', "There's no name yet. Type your name to join."],
    ['without a letter or number', '!!', 'A name needs a letter or a number. Add one to join.'],
  ])('refuses a name %s beside the field, keeping what was typed', async (_, typed, message) => {
    const { screen, onAdd, gapPasses } = await renderModal();
    const field = screen.getByRole('textbox', { name: 'Your name' });
    await userEvent.fill(field, typed);
    await userEvent.keyboard('{Enter}');
    gapPasses();
    expect(onAdd).not.toHaveBeenCalled();
    await expect.element(field).toHaveAccessibleDescription(message);
    await expect.element(field).toHaveAttribute('aria-invalid', 'true');
    await expect.element(field).toHaveValue(typed);
  });

  it('clears the refusal, then says it again, each time Join is pressed', async () => {
    const { screen, gapPasses } = await renderModal();
    const field = screen.getByRole('textbox', { name: 'Your name' });
    const message = 'A name needs a letter or a number. Add one to join.';
    await userEvent.fill(field, '!!');
    await userEvent.keyboard('{Enter}');
    gapPasses();
    await expect.element(screen.getByText(message)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    await expect.element(screen.getByText(message)).not.toBeInTheDocument();
    gapPasses();
    await expect.element(screen.getByText(message)).toBeVisible();
  });

  it('says the refusal only once the gap it’s given has passed', async () => {
    const { screen, scheduler } = await renderModal({ refusalGapMs: 250 });
    const field = screen.getByRole('textbox', { name: 'Your name' });
    await userEvent.fill(field, '!!');
    await userEvent.keyboard('{Enter}');
    scheduler.advance(249);
    await expect.element(field).toHaveAccessibleDescription('');
    scheduler.advance(1);
    await expect
      .element(field)
      .toHaveAccessibleDescription('A name needs a letter or a number. Add one to join.');
  });

  it('leaves no refusal waiting once it closes, after Join is pressed twice within the gap', async () => {
    const { screen, scheduler } = await renderModal();
    await userEvent.fill(screen.getByRole('textbox', { name: 'Your name' }), '!!');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(scheduler.pending()).toBe(1);
    await screen.unmount();
    expect(scheduler.pending()).toBe(0);
  });

  it('takes the refusal away once you change the name', async () => {
    const { screen, gapPasses } = await renderModal();
    const field = screen.getByRole('textbox', { name: 'Your name' });
    await userEvent.fill(field, '!!');
    await userEvent.keyboard('{Enter}');
    gapPasses();
    await userEvent.fill(field, '!!Jo');
    await expect.element(field).toHaveAccessibleDescription('');
    await expect
      .element(screen.getByText('A name needs a letter or a number', { exact: false }))
      .not.toBeInTheDocument();
  });

  it('removes the person whose remove button you press', async () => {
    const { screen, onRemove } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Alex' }));
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(alex.id);
  });

  it('offers no remove button when only one person is on the bill', async () => {
    const { screen } = await renderModal({ participants: [alex] });
    await expect.element(screen.getByRole('button', { name: 'Alex', exact: true })).toBeVisible();
    await expect
      .element(screen.getByRole('button', { name: 'Remove Alex' }))
      .not.toBeInTheDocument();
  });

  it('prompts for the first person when nobody is on the bill', async () => {
    const { screen } = await renderModal({ participants: [] });
    await expect.element(screen.getByText('Add the first person to this receipt.')).toBeVisible();
  });

  it('closes with Done, since each change applies at once', async () => {
    const { screen, onClose } = await renderModal();
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await expect.element(sheet.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    await userEvent.click(sheet.getByRole('button', { name: 'Done' }));
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
  });

  it('stays open on a tap inside it, and closes on a tap outside it', async () => {
    const { screen, onClose, onSelect } = await renderModal();
    const sheet = screen.getByRole('dialog', { name: 'Who are you on this bill?' });
    await userEvent.click(screen.getByRole('heading', { name: 'Who are you on this bill?' }));
    expect(onClose).not.toHaveBeenCalled();
    // The scrim above the sheet is the dialog's own top; `force` taps it without waiting.
    await userEvent.click(sheet, { position: { x: 8, y: 8 }, force: true });
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the sheet open while a person is removed', async () => {
    const { screen, onClose, onRemove } = await renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Alex' }));
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(alex.id);
    await expect.element(screen.getByRole('dialog')).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
  });
});
