import { describe, expect, it } from 'vitest';
import type { Card } from '@whatnow/shared';
import { formatPicks, sharedPicks } from './share';

const card = (id: string, emoji?: string): Card => ({
  id,
  title: id[0]!.toUpperCase() + id.slice(1),
  tags: [],
  source: 'local',
  ...(emoji ? { emoji } : {}),
});
const cards = [card('inception', '🎬'), card('pizza', '🍕'), card('walk'), card('sushi', '🍣')];

describe('sharedPicks', () => {
  it('uses the single winner when only one card is left', () => {
    const picks = sharedPicks({ cards, matches: ['pizza'], almostMatches: [] });
    expect(picks.map((c) => c.id)).toEqual(['pizza']);
  });

  it('otherwise uses up to three matches, in match order', () => {
    const picks = sharedPicks({
      cards,
      matches: ['sushi', 'walk', 'pizza', 'inception'],
      almostMatches: [],
    });
    expect(picks.map((c) => c.id)).toEqual(['sushi', 'walk', 'pizza']);
  });

  it("uses a finished combo night's picks, in order", () => {
    const picks = sharedPicks({
      cards: [],
      matches: [],
      almostMatches: [],
      combo: {
        decks: ['activities', 'food', 'movies'],
        step: 3,
        picks: [
          { deckId: 'activities', card: cards[2]! },
          { deckId: 'food', card: cards[1]! },
          { deckId: 'movies', card: cards[0]! },
        ],
      },
    });
    expect(picks.map((c) => c.id)).toEqual(['walk', 'pizza', 'inception']);
  });

  it('is empty without matches', () => {
    expect(sharedPicks({ cards, matches: [], almostMatches: [{ cardId: 'a', likes: 1 }] })).toEqual(
      [],
    );
  });
});

describe('formatPicks', () => {
  it('joins emoji and titles with a plus', () => {
    expect(formatPicks([cards[0]!, cards[1]!])).toBe('🎬 Inception + 🍕 Pizza');
  });

  it('leaves out a missing emoji', () => {
    expect(formatPicks([cards[2]!])).toBe('Walk');
  });
});
