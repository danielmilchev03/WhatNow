import { describe, expect, it, vi } from 'vitest';
import { createDefaultRegistry } from './index';
import type { FetchFn } from './tmdb';

const SOFIA = { lat: 42.6977, lon: 23.3219, radiusMeters: 1000 };

/** Answers both APIs, so the test can see which one the places deck used. */
const fakeFetch = vi.fn<FetchFn>(async (url) =>
  url.includes('foursquare')
    ? Response.json({ results: [{ fsq_place_id: 'x', name: 'From Foursquare', distance: 10 }] })
    : Response.json({
        elements: [
          {
            type: 'node',
            id: 1,
            lat: 42.698,
            lon: 23.322,
            tags: { amenity: 'cafe', name: 'From OSM' },
          },
        ],
      }),
);

describe('places provider selection', () => {
  it('uses OpenStreetMap by default', async () => {
    const registry = createDefaultRegistry({ fetch: fakeFetch });
    const [card] = await registry.getCards('places', { location: SOFIA });
    expect(card!.title).toBe('From OSM');
  });

  it('uses Foursquare when chosen and a key is set', async () => {
    const registry = createDefaultRegistry({
      fetch: fakeFetch,
      placesProvider: 'foursquare',
      foursquareApiKey: 'key',
    });
    const [card] = await registry.getCards('places', { location: SOFIA, tags: ['cafe'] });
    expect(card!.title).toBe('From Foursquare');
  });

  it('falls back to OpenStreetMap when Foursquare is chosen without a key', async () => {
    const registry = createDefaultRegistry({ fetch: fakeFetch, placesProvider: 'foursquare' });
    const [card] = await registry.getCards('places', { location: SOFIA });
    expect(card!.title).toBe('From OSM');
  });
});
