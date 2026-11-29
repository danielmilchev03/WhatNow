import { describe, expect, it } from 'vitest';
import { nextRoundCardIds } from './rounds';

describe('nextRoundCardIds', () => {
  it('lists matches first, then almost matches, without duplicates', () => {
    expect(
      nextRoundCardIds({
        matches: ['b', 'a'],
        almostMatches: [
          { cardId: 'c', likes: 2 },
          { cardId: 'a', likes: 2 },
        ],
      }),
    ).toEqual(['b', 'a', 'c']);
  });

  it('is empty without matches', () => {
    expect(nextRoundCardIds({ matches: [], almostMatches: [] })).toEqual([]);
  });
});
