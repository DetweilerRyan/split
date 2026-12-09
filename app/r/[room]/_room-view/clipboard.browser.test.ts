import { describe, expect, it } from 'vitest';
import { systemClipboard } from './clipboard';

describe('systemClipboard', () => {
  it("is the browser's clipboard", () => {
    expect(systemClipboard()).toBe(navigator.clipboard);
  });
});
