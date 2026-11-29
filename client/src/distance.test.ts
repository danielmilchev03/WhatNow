import { describe, expect, it } from 'vitest';
import { formatDistance } from './distance';

describe('formatDistance', () => {
  it('uses meters below 1 km, rounded to 10 m', () => {
    expect(formatDistance(654)).toEqual(['distance.meters', { count: 650 }]);
  });

  it('can use another key prefix', () => {
    expect(formatDistance(80, 'card.distance')).toEqual(['card.distance.meters', { count: 80 }]);
  });

  it('uses kilometers with one decimal from 1 km', () => {
    expect(formatDistance(1000)).toEqual(['distance.km', { count: 1 }]);
    expect(formatDistance(1549)).toEqual(['distance.km', { count: 1.5 }]);
  });
});
