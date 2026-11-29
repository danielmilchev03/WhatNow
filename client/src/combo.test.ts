import { describe, expect, it } from 'vitest';
import { isComboFinished } from './combo';

describe('isComboFinished', () => {
  it('is false without a combo or while decks are left', () => {
    expect(isComboFinished(undefined)).toBe(false);
    expect(isComboFinished({ decks: ['activities', 'food'], step: 1, picks: [] })).toBe(false);
  });

  it('is true once every deck has a pick', () => {
    expect(isComboFinished({ decks: ['activities', 'food'], step: 2, picks: [] })).toBe(true);
  });
});
