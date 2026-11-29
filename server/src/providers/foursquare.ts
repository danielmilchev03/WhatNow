import { z } from 'zod';
import type {
  Card,
  CardProvider,
  DeckOptions,
  DeckUnavailableReason,
  GeoLocation,
} from '@whatnow/shared';
import { TtlCache } from '../cache';
import { PLACE_CATEGORIES, type PlaceCategory, type PlaceKind } from './places';
import type { FetchFn } from './tmdb';

const API_URL = 'https://places-api.foursquare.com/places/search';
const API_VERSION = '2025-06-17';
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_PLACES = 60;
/** Foursquare returns at most 50 results per search. */
const PER_SEARCH = 50;

/** Text searches per category; free text means no dependency on Foursquare's category IDs. */
const CATEGORY_QUERIES: Record<PlaceCategory, string> = {
  restaurant: 'restaurant',
  cafe: 'coffee',
  bar: 'bar',
  cinema: 'movie theater',
  park: 'park',
};
const CATEGORY_IDS = Object.keys(PLACE_CATEGORIES) as PlaceCategory[];

const searchSchema = z.object({
  results: z.array(
    z.object({
      fsq_place_id: z.string(),
      name: z.string(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
      distance: z.number().optional(),
      categories: z.array(z.object({ name: z.string() })).default([]),
      website: z.string().optional(),
      location: z.object({ formatted_address: z.string().optional() }).optional(),
    }),
  ),
});

type FoursquarePlace = z.infer<typeof searchSchema>['results'][number];

export function toFoursquareCard(place: FoursquarePlace, kind: PlaceKind): Card {
  const meta: Record<string, string | number> = {};
  if (place.distance !== undefined) meta.distanceMeters = place.distance;
  if (place.latitude !== undefined) meta.lat = place.latitude;
  if (place.longitude !== undefined) meta.lon = place.longitude;
  const detail = place.categories[0]?.name;

  return {
    id: `fsq-${place.fsq_place_id}`,
    title: place.name,
    subtitle: [kind.label, detail !== kind.label ? detail : undefined].filter(Boolean).join(' · '),
    description: place.location?.formatted_address,
    emoji: kind.emoji,
    tags: [kind.tag],
    link: place.website ?? `https://foursquare.com/v/${place.fsq_place_id}`,
    meta,
    source: 'foursquare',
  };
}

export interface FoursquareOptions {
  /** A Foursquare Places "service key". */
  apiKey: string | undefined;
  fetch?: FetchFn;
  cacheTtlMs?: number;
}

/**
 * Nearby places from the Foursquare Places API, as an alternative to OpenStreetMap
 * (richer data, needs a key). Registered in front of OSM, so OSM takes over without a key
 * or when Foursquare fails.
 */
export class FoursquarePlacesProvider implements CardProvider {
  readonly deckId = 'places' as const;
  private readonly fetchFn: FetchFn;
  private readonly cache: TtlCache<Card[]>;

  constructor(private readonly options: FoursquareOptions) {
    this.fetchFn = options.fetch ?? ((url, init) => fetch(url, init));
    this.cache = new TtlCache(options.cacheTtlMs ?? CACHE_TTL_MS);
  }

  isAvailable(): boolean {
    return Boolean(this.options.apiKey);
  }

  unavailableReason(): DeckUnavailableReason {
    return 'MISSING_API_KEY';
  }

  async getTags(): Promise<string[]> {
    return [...CATEGORY_IDS];
  }

  async getCards(options: DeckOptions): Promise<Card[]> {
    const location = options.location;
    if (!location) throw new Error('The places deck needs a location');

    const searches: { query: string; kind: PlaceKind }[] = options.placeQuery
      ? [
          {
            query: options.placeQuery.label,
            kind: {
              tag: options.placeQuery.tag,
              label: options.placeQuery.label,
              emoji: options.placeQuery.emoji ?? '📍',
            },
          },
        ]
      : (options.tags?.length
          ? CATEGORY_IDS.filter((c) => options.tags!.includes(c))
          : CATEGORY_IDS
        ).map((c) => ({
          query: CATEGORY_QUERIES[c],
          kind: { tag: c, label: PLACE_CATEGORIES[c].label, emoji: PLACE_CATEGORIES[c].emoji },
        }));

    const results = await Promise.all(searches.map((s) => this.search(location, s.query, s.kind)));
    const seen = new Set<string>();
    return results
      .flat()
      .filter((card) => !seen.has(card.id) && seen.add(card.id))
      .sort((a, b) => Number(a.meta?.distanceMeters ?? 0) - Number(b.meta?.distanceMeters ?? 0))
      .slice(0, options.limit ?? MAX_PLACES);
  }

  /** One cached search; rounded to ~100 m so nearby hosts share the cache. */
  private search(location: GeoLocation, query: string, kind: PlaceKind): Promise<Card[]> {
    const { lat, lon, radiusMeters } = location;
    const key = `${lat.toFixed(3)},${lon.toFixed(3)},${radiusMeters},${query}`;
    return this.cache.getOrLoad(key, async () => {
      const params = new URLSearchParams({
        ll: `${lat},${lon}`,
        radius: String(Math.round(radiusMeters)),
        query,
        limit: String(PER_SEARCH),
        sort: 'DISTANCE',
      });
      const res = await this.fetchFn(`${API_URL}?${params}`, {
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${this.options.apiKey}`,
          'x-places-api-version': API_VERSION,
        },
      });
      if (!res.ok) throw new Error(`Foursquare responded ${res.status}`);
      const { results } = searchSchema.parse(await res.json());
      return results
        .filter((p) => p.distance === undefined || p.distance <= radiusMeters)
        .map((p) => toFoursquareCard(p, kind));
    });
  }
}
