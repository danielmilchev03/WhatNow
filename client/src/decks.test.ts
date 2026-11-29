import { describe, expect, it } from 'vitest';
import { pickDeck } from './decks';

describe('pickDeck', () => {
  it('keeps an available choice', () => {
    expect(pickDeck([{ id: 'movies', available: true }], 'movies')).toBe('movies');
  });

  it('moves off an unavailable deck to the first available one', () => {
    const decks = [
      { id: 'movies' as const, available: false, reason: 'MISSING_API_KEY' as const },
      { id: 'food' as const, available: true },
    ];
    expect(pickDeck(decks, 'movies')).toBe('food');
  });

  it('keeps the choice while decks are still loading', () => {
    expect(pickDeck([], 'movies')).toBe('movies');
  });
});
