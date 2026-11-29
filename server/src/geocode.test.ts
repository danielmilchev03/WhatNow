import { describe, expect, it, vi } from 'vitest';
import { Geocoder, shortLabel } from './geocode';
import type { FetchFn } from './providers/tmdb';

const SOFIA = [
  { lat: '42.6977', lon: '23.3219', display_name: 'Sofia, Sredets, Sofia City, Bulgaria' },
];

const geocoder = (fetchFn: FetchFn, minIntervalMs = 0) =>
  new Geocoder({ userAgent: 'WhatNow/test', fetch: fetchFn, minIntervalMs });

describe('Geocoder', () => {
  it('returns the first match with a User-Agent', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => Response.json(SOFIA));
    expect(await geocoder(fetchFn).geocode('Sofia')).toEqual({
      lat: 42.6977,
      lon: 23.3219,
      label: 'Sofia, Bulgaria',
    });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(new URL(url).searchParams.get('q')).toBe('sofia');
    expect(new URL(url).searchParams.get('accept-language')).toBe('en');
    expect(init?.headers).toMatchObject({ 'user-agent': 'WhatNow/test' });
  });

  it('returns null when nothing matches', async () => {
    expect(await geocoder(async () => Response.json([])).geocode('Nowhereville')).toBeNull();
  });

  it('caches by normalized query', async () => {
    const fetchFn = vi.fn<FetchFn>(async () => Response.json(SOFIA));
    const g = geocoder(fetchFn);
    await g.geocode('Sofia');
    await g.geocode('  sofia ');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('spaces requests out', async () => {
    const times: number[] = [];
    const fetchFn = vi.fn<FetchFn>(async () => {
      times.push(Date.now());
      return Response.json(SOFIA);
    });
    const g = geocoder(fetchFn, 50);
    await Promise.all([g.geocode('a1'), g.geocode('b2')]);
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(45);
  });
});

describe('shortLabel', () => {
  it('keeps the first and last parts', () => {
    expect(shortLabel('Sofia, Sredets, Sofia City, Bulgaria')).toBe('Sofia, Bulgaria');
    expect(shortLabel('Plovdiv, Bulgaria')).toBe('Plovdiv, Bulgaria');
  });
});
