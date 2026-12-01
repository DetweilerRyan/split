import { describe, expect, it } from 'vitest';
import { createStoredTextSchema } from './storedText';

describe('createStoredTextSchema', () => {
  it('reads a non-empty string as it is', () => {
    expect(createStoredTextSchema('Receipt').parse('Lunch')).toBe('Lunch');
  });

  it('reads an empty or missing value as the fallback', () => {
    expect(createStoredTextSchema('Receipt').parse('')).toBe('Receipt');
    expect(createStoredTextSchema('Receipt').parse(undefined)).toBe('Receipt');
  });

  it('reads a value that is not a string as the fallback, not as its stringified form', () => {
    expect(createStoredTextSchema('Receipt').parse(42)).toBe('Receipt');
    expect(createStoredTextSchema('Receipt').parse({ title: 'Lunch' })).toBe('Receipt');
  });
});
