import { describe, expect, it } from 'vitest';
import { PRICE_LEVELS, SETTINGS, type Card } from '@whatnow/shared';
import { LocalJsonProvider, collectTags, filterCards } from './localJson';

const card = (id: string, tags: string[]): Card => ({ id, title: id, tags, source: 'local' });

describe('collectTags', () => {
  it('returns each tag once, sorted', () => {
    expect(collectTags([card('a', ['drama', 'comedy']), card('b', ['action', 'drama'])])).toEqual([
      'action',
      'comedy',
      'drama',
    ]);
  });
});

describe('filterCards', () => {
  const cards = [card('a', ['drama']), card('b', ['comedy']), card('c', ['drama', 'comedy'])];

  it('returns everything without filters', () => {
    expect(filterCards(cards, {})).toEqual(cards);
  });

  it('keeps cards with at least one of the tags', () => {
    expect(filterCards(cards, { tags: ['comedy'] }).map((c) => c.id)).toEqual(['b', 'c']);
  });

  it('applies the limit after filtering', () => {
    expect(filterCards(cards, { tags: ['drama'], limit: 1 }).map((c) => c.id)).toEqual(['a']);
  });
});

describe.each([
  ['movies', 30],
  ['tv', 20],
  ['activities', 20],
  ['food', 20],
] as const)('LocalJsonProvider(%s)', (deckId, minCards) => {
  const provider = new LocalJsonProvider(deckId);

  it('loads valid cards with unique ids', async () => {
    const cards = await provider.getCards({});
    expect(cards.length).toBeGreaterThanOrEqual(minCards);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
    for (const c of cards) {
      expect(c.source).toBe('local');
      expect(c.emoji).toBeTruthy();
      expect(c.tags.length).toBeGreaterThan(0);
    }
  });
});

describe('activities deck', () => {
  it('gives every activity a duration, price level and setting', async () => {
    const cards = await new LocalJsonProvider('activities').getCards({});
    for (const card of cards) {
      expect(card.meta?.durationMinutes, card.id).toBeTypeOf('number');
      expect(PRICE_LEVELS, card.id).toContain(card.meta?.price);
      expect(SETTINGS, card.id).toContain(card.meta?.setting);
    }
  });
});
