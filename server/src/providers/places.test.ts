import { describe, expect, it, vi } from 'vitest';
import type { GeoLocation } from '@whatnow/shared';
import {
  OverpassPlacesProvider,
  boundingBox,
  buildOverpassQuery,
  buildTagQuery,
  distanceMeters,
  toPlaceCard,
} from './places';
import type { FetchFn } from './tmdb';

const SOFIA: GeoLocation = { lat: 42.6977, lon: 23.3219, radiusMeters: 1000 };

const ELEMENTS = [
  {
    type: 'node',
    id: 2,
    lat: 42.7,
    lon: 23.33,
    tags: {
      amenity: 'restaurant',
      name: 'Far Trattoria',
      cuisine: 'italian;pizza',
      website: 'https://example.com',
    },
  },
  { type: 'node', id: 1, lat: 42.698, lon: 23.322, tags: { amenity: 'cafe', name: 'Near Café' } },
  {
    type: 'way',
    id: 3,
    center: { lat: 42.699, lon: 23.323 },
    tags: { leisure: 'park', name: 'Borisova' },
  },
  { type: 'node', id: 4, lat: 42.698, lon: 23.322, tags: { amenity: 'restaurant' } },
  { type: 'node', id: 5, lat: 42.698, lon: 23.322, tags: { amenity: 'pub', name: 'The Pub' } },
];

function fakeOverpass() {
  return vi.fn<FetchFn>(async () => Response.json({ elements: ELEMENTS }));
}

const provider = (fetchFn: FetchFn) =>
  new OverpassPlacesProvider({
    url: 'https://overpass.example/api/interpreter',
    userAgent: 'WhatNow/test (contact: test@example.com)',
    fetch: fetchFn,
  });

describe('buildOverpassQuery', () => {
  it('asks for named places of the categories inside the bounding box', () => {
    const query = buildOverpassQuery(SOFIA, ['restaurant', 'bar', 'park']);
    const [s, w, n, e] = boundingBox(SOFIA).map((x) => x.toFixed(6));
    expect(query).toBe(
      [
        `[out:json][timeout:25][bbox:${s},${w},${n},${e}];`,
        '(',
        '  nw["amenity"~"^(restaurant|bar|pub)$"]["name"];',
        '  nw["leisure"~"^(park)$"]["name"];',
        ');',
        'out center tags;',
      ].join('\n'),
    );
  });
});

describe('buildTagQuery', () => {
  it('asks for named places with exactly that tag', () => {
    expect(buildTagQuery(SOFIA, 'leisure=bowling_alley')).toContain(
      '  nw["leisure"="bowling_alley"]["name"];',
    );
  });
});

describe('boundingBox', () => {
  it('contains the whole circle', () => {
    const [south, west, north, east] = boundingBox(SOFIA);
    const r = SOFIA.radiusMeters;
    expect(distanceMeters(SOFIA, { lat: north, lon: SOFIA.lon })).toBeCloseTo(r, -1);
    expect(distanceMeters(SOFIA, { lat: south, lon: SOFIA.lon })).toBeCloseTo(r, -1);
    expect(distanceMeters(SOFIA, { lat: SOFIA.lat, lon: east })).toBeCloseTo(r, -1);
    expect(distanceMeters(SOFIA, { lat: SOFIA.lat, lon: west })).toBeCloseTo(r, -1);
  });
});

describe('distanceMeters', () => {
  it('is zero for the same point and about 111 km per degree of latitude', () => {
    expect(distanceMeters(SOFIA, SOFIA)).toBe(0);
    expect(distanceMeters({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111_195, -1);
  });
});

describe('toPlaceCard', () => {
  it('maps name, category, cuisine, distance and website', () => {
    const card = toPlaceCard(ELEMENTS[0] as never, SOFIA)!;
    expect(card).toMatchObject({
      id: 'osm-node-2',
      title: 'Far Trattoria',
      subtitle: 'Restaurant · Italian · Pizza',
      emoji: '🍽️',
      tags: ['restaurant', 'italian', 'pizza'],
      link: 'https://example.com',
      source: 'osm',
      meta: { cuisine: 'Italian, Pizza' },
    });
    expect(card.meta?.distanceMeters).toBeGreaterThan(500);
  });

  it('uses the center of ways and links to OSM without a website', () => {
    const card = toPlaceCard(ELEMENTS[2] as never, SOFIA)!;
    expect(card.link).toBe('https://www.openstreetmap.org/way/3');
    expect(card.meta).toMatchObject({ lat: 42.699, lon: 23.323 });
  });

  it('skips places without a name', () => {
    expect(toPlaceCard(ELEMENTS[3] as never, SOFIA)).toBeUndefined();
  });
});

describe('OverpassPlacesProvider', () => {
  it('returns named places nearest first', async () => {
    const cards = await provider(fakeOverpass()).getCards({ location: SOFIA });
    expect(cards.map((c) => c.title)).toEqual([
      'Near Café',
      'The Pub',
      'Borisova',
      'Far Trattoria',
    ]);
  });

  it('sends the query with a User-Agent', async () => {
    const fetchFn = fakeOverpass();
    await provider(fetchFn).getCards({ location: SOFIA });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://overpass.example/api/interpreter');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      'user-agent': 'WhatNow/test (contact: test@example.com)',
    });
    const query = new URLSearchParams(String(init?.body)).get('data')!;
    expect(query).toContain('nw["amenity"~"^(restaurant|cafe|bar|pub|cinema)$"]["name"];');
    expect(query).toContain('nw["leisure"~"^(park)$"]["name"];');
  });

  it('filters categories locally, without another request', async () => {
    const fetchFn = fakeOverpass();
    const p = provider(fetchFn);
    expect((await p.getCards({ location: SOFIA, tags: ['cafe'] })).map((c) => c.title)).toEqual([
      'Near Café',
    ]);
    expect(
      (await p.getCards({ location: SOFIA, tags: ['park', 'bar'] })).map((c) => c.title),
    ).toEqual(['The Pub', 'Borisova']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('drops places outside the radius (the bounding box corners)', async () => {
    const corner = {
      type: 'node',
      id: 9,
      lat: 42.7065,
      lon: 23.3335,
      tags: { amenity: 'cafe', name: 'Corner' },
    };
    const fetchFn: FetchFn = async () => Response.json({ elements: [...ELEMENTS, corner] });
    const cards = await provider(fetchFn).getCards({ location: SOFIA });
    expect(cards.map((c) => c.title)).not.toContain('Corner');
  });

  it('caches results per area', async () => {
    const fetchFn = fakeOverpass();
    const p = provider(fetchFn);
    await p.getCards({ location: SOFIA });
    await p.getCards({ location: { ...SOFIA, lat: SOFIA.lat + 0.0001 } });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await p.getCards({ location: { ...SOFIA, radiusMeters: 2000 } });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('needs a location', async () => {
    await expect(provider(fakeOverpass()).getCards({})).rejects.toThrow('location');
  });

  it('returns nothing for unknown categories', async () => {
    const fetchFn = fakeOverpass();
    expect(await provider(fetchFn).getCards({ location: SOFIA, tags: ['zoo'] })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fails on HTTP errors', async () => {
    const failing: FetchFn = async () => new Response('busy', { status: 429 });
    await expect(provider(failing).getCards({ location: SOFIA })).rejects.toThrow('429');
  });

  it('searches one kind of place for a follow-up, labelled like the matched card', async () => {
    const alley = {
      type: 'node',
      id: 7,
      lat: 42.698,
      lon: 23.322,
      tags: { leisure: 'bowling_alley', name: 'Strike Zone' },
    };
    const fetchFn = vi.fn<FetchFn>(async () => Response.json({ elements: [alley] }));
    const p = provider(fetchFn);
    const cards = await p.getCards({
      location: SOFIA,
      placeQuery: { tag: 'leisure=bowling_alley', label: 'Bowling', emoji: '🎳' },
    });
    expect(cards).toEqual([
      expect.objectContaining({ title: 'Strike Zone', subtitle: 'Bowling', emoji: '🎳' }),
    ]);
    const query = new URLSearchParams(String(fetchFn.mock.calls[0]![1]?.body)).get('data')!;
    expect(query).toContain('nw["leisure"="bowling_alley"]["name"];');

    // A normal places search for the same area is cached separately.
    await p.getCards({ location: SOFIA });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
