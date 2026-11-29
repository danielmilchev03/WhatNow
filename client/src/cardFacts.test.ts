import { describe, expect, it } from 'vitest';
import { SETTINGS } from '@whatnow/shared';
import { cardFacts } from './cardFacts';
import en from './locales/en.json';

describe('cardFacts', () => {
  it('returns nothing without meta', () => {
    expect(cardFacts(undefined)).toEqual([]);
  });

  it('shows short durations in minutes and longer ones in half hours', () => {
    expect(cardFacts({ durationMinutes: 45 })).toEqual([
      { key: 'card.durationMinutes', values: { count: 45 } },
    ]);
    expect(cardFacts({ durationMinutes: 90 })).toEqual([
      { key: 'card.durationHours', values: { count: 1.5 } },
    ]);
    expect(cardFacts({ durationMinutes: 150 })).toEqual([
      { key: 'card.durationHours', values: { count: 2.5 } },
    ]);
  });

  it('shows price and setting in a fixed order', () => {
    expect(cardFacts({ setting: 'outdoor', price: '$$', durationMinutes: 60 })).toEqual([
      { key: 'card.durationHours', values: { count: 1 } },
      { key: 'card.price', values: { price: '$$' } },
      { key: 'card.setting.outdoor' },
    ]);
  });

  it('ignores unknown values and unrelated meta', () => {
    expect(cardFacts({ price: 'cheap', setting: 'space', year: 2010, placeQuery: 'x' })).toEqual(
      [],
    );
  });

  it('shows the distance first', () => {
    expect(cardFacts({ rating: 8, distanceMeters: 1234 })[0]).toEqual({
      key: 'card.distance.km',
      values: { count: 1.2 },
    });
    expect(en.card.distance.meters).toBeTruthy();
  });

  it('shows a rating with one decimal', () => {
    expect(cardFacts({ rating: 8 })).toEqual([{ key: 'card.rating', values: { rating: '8.0' } }]);
  });

  it('shows where to watch', () => {
    expect(cardFacts({ watchProviders: 'Netflix, HBO Max' })).toEqual([
      { key: 'card.watchOn', values: { providers: 'Netflix, HBO Max' } },
    ]);
  });

  it('has a label for every setting', () => {
    for (const setting of SETTINGS) expect(en.card.setting[setting]).toBeTruthy();
  });
});
