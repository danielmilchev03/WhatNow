import { describe, expect, it, vi } from 'vitest';
import type { GeoLocation } from '@whatnow/shared';
import { FoursquarePlacesProvider } from './foursquare';
import type { FetchFn } from './tmdb';

const SOFIA: GeoLocation = { lat: 42.6977, lon: 23.3219, radiusMeters: 1000 };

/** Fake API: answers every search with places named after the query. */
function fakeFoursquare() {
  return vi.fn<FetchFn>(async (url) => {
    const query = new URL(url).searchParams.get('query')!;
    return Response.json({
      results: [
        {
          fsq_place_id: `${query}-near`,
          name: `Near ${query}`,
          latitude: 42.698,
          longitude: 23.322,
          distance: 120,
          categories: [{ name: 'Italian Restaurant' }],
          location: { formatted_address: 'Vitosha Blvd 1, Sofia' },
          website: 'https://example.com',
        },
        { fsq_place_id: `${query}-far`, name: `Far ${query}`, distance: 5000, categories: [] },
      ],
    });
  });
}

const provider = (fetchFn: FetchFn, apiKey = 'fsq-key') =>
  new FoursquarePlacesProvider({ apiKey, fetch: fetchFn });

describe('FoursquarePlacesProvider', () => {
  it('needs a key', () => {
    expect(provider(fakeFoursquare()).isAvailable()).toBe(true);
    expect(provider(fakeFoursquare(), '').isAvailable()).toBe(false);
    expect(provider(fakeFoursquare(), '').unavailableReason()).toBe('MISSING_API_KEY');
  });

  it('searches each requested category near the point with the right headers', async () => {
    const fetchFn = fakeFoursquare();
    await provider(fetchFn).getCards({ location: SOFIA, tags: ['cafe', 'bar'] });
    const urls = fetchFn.mock.calls.map(([url]) => new URL(url));
    expect(urls.map((u) => u.searchParams.get('query')).sort()).toEqual(['bar', 'coffee']);
    expect(urls[0]!.origin + urls[0]!.pathname).toBe(
      'https://places-api.foursquare.com/places/search',
    );
    expect(urls[0]!.searchParams.get('ll')).toBe('42.6977,23.3219');
    expect(urls[0]!.searchParams.get('radius')).toBe('1000');
    expect(fetchFn.mock.calls[0]![1]?.headers).toMatchObject({
      authorization: 'Bearer fsq-key',
      'x-places-api-version': '2025-06-17',
    });
  });

  it('maps places to cards, drops ones outside the radius, nearest first', async () => {
    const cards = await provider(fakeFoursquare()).getCards({
      location: SOFIA,
      tags: ['restaurant'],
    });
    expect(cards).toEqual([
      {
        id: 'fsq-restaurant-near',
        title: 'Near restaurant',
        subtitle: 'Restaurant · Italian Restaurant',
        description: 'Vitosha Blvd 1, Sofia',
        emoji: '🍽️',
        tags: ['restaurant'],
        link: 'https://example.com',
        meta: { distanceMeters: 120, lat: 42.698, lon: 23.322 },
        source: 'foursquare',
      },
    ]);
  });

  it('searches by the matched card for a follow-up', async () => {
    const fetchFn = fakeFoursquare();
    const [card] = await provider(fetchFn).getCards({
      location: SOFIA,
      placeQuery: { tag: 'leisure=bowling_alley', label: 'Bowling', emoji: '🎳' },
    });
    expect(new URL(fetchFn.mock.calls[0]![0]).searchParams.get('query')).toBe('Bowling');
    expect(card).toMatchObject({ emoji: '🎳', tags: ['leisure=bowling_alley'] });
  });

  it('caches each search', async () => {
    const fetchFn = fakeFoursquare();
    const p = provider(fetchFn);
    await p.getCards({ location: SOFIA });
    const calls = fetchFn.mock.calls.length;
    expect(calls).toBe(5);
    await p.getCards({ location: SOFIA, tags: ['park'] });
    expect(fetchFn.mock.calls.length).toBe(calls);
  });

  it('fails on HTTP errors so OpenStreetMap can take over', async () => {
    const failing: FetchFn = async () => new Response('unauthorized', { status: 401 });
    await expect(provider(failing).getCards({ location: SOFIA })).rejects.toThrow('401');
  });
});
