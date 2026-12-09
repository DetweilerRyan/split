import { afterEach, describe, expect, it, vi } from 'vitest';
import { askToConfirm } from './confirmDialog';

afterEach(() => vi.restoreAllMocks());

// The browser's own dialog would block the page, so the test answers it at the edge.
describe('askToConfirm', () => {
  it.each([true, false])('asks the question, and says %s when the person does', (answer) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(answer);
    expect(askToConfirm('Discard your draft?')).toBe(answer);
    expect(confirm).toHaveBeenCalledExactlyOnceWith('Discard your draft?');
  });
});
