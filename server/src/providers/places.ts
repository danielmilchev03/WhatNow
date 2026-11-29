import { z } from 'zod';
import type { Card, CardProvider, DeckOptions, GeoLocation } from '@whatnow/shared';
import { TtlCache } from '../cache';
import type { FetchFn } from './tmdb';

/** Place categories the host can pick, with the OpenStreetMap tags they match. */
export const PLACE_CATEGORIES = {
  restaurant: { emoji: '🍽️', label: 'Restaurant', osm: [['amenity', 'restaurant']] },
  cafe: { emoji: '☕', label: 'Café', osm: [['amenity', 'cafe']] },
  bar: {
    emoji: '🍻',
    label: 'Bar',
    osm: [
      ['amenity', 'bar'],
      ['amenity', 'pub'],
    ],
  },
  cinema: { emoji: '🎬', label: 'Cinema', osm: [['amenity', 'cinema']] },
  park: { emoji: '🌳', label: 'Park', osm: [['leisure', 'park']] },
} as const satisfies Record<string, { emoji: string; label: string; osm: [string, string][] }>;

export type PlaceCategory = keyof typeof PLACE_CATEGORIES;
const CATEGORY_IDS = Object.keys(PLACE_CATEGORIES) as PlaceCategory[];

const CACHE_TTL_MS = 60 * 60 * 1000;
/** Cards dealt per room, nearest first. */
const MAX_PLACES = 60;
/** The public Overpass instance can take 30-50 s when busy; give up after this. */
const REQUEST_TIMEOUT_MS = 60_000;

/** South, west, north, east of a square that contains the circle. */
export function boundingBox({
  lat,
  lon,
  radiusMeters,
}: GeoLocation): [number, number, number, number] {
  const dLat = radiusMeters / 111_320;
  const dLon = radiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
}

function overpassQuery(location: GeoLocation, selectors: string[]): string {
  const bbox = boundingBox(location)
    .map((n) => n.toFixed(6))
    .join(',');
  return `[out:json][timeout:25][bbox:${bbox}];\n(\n${selectors.join('\n')}\n);\nout center tags;`;
}

/**
 * Overpass QL for named places of the given categories. A bounding box with one regex per
 * OSM key is much cheaper for the public instance than one `around` filter per category;
 * the exact radius is applied afterwards.
 */
export function buildOverpassQuery(location: GeoLocation, categories: PlaceCategory[]): string {
  const valuesByKey = new Map<string, string[]>();
  for (const c of categories) {
    for (const [k, v] of PLACE_CATEGORIES[c].osm) {
      valuesByKey.set(k, [...(valuesByKey.get(k) ?? []), v]);
    }
  }
  return overpassQuery(
    location,
    [...valuesByKey].map(([k, values]) => `  nw["${k}"~"^(${values.join('|')})$"]["name"];`),
  );
}

/** Overpass QL for named places with one `key=value` tag, e.g. "leisure=bowling_alley". */
export function buildTagQuery(location: GeoLocation, tag: string): string {
  const [key, value] = tag.split('=');
  return overpassQuery(location, [`  nw["${key}"="${value}"]["name"];`]);
}

/** Great-circle distance in meters (haversine). */
export function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6_371_000;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const overpassSchema = z.object({
  elements: z.array(
    z.object({
      type: z.enum(['node', 'way', 'relation']),
      id: z.number(),
      lat: z.number().optional(),
      lon: z.number().optional(),
      center: z.object({ lat: z.number(), lon: z.number() }).optional(),
      tags: z.record(z.string(), z.string()).default({}),
    }),
  ),
});

type OverpassElement = z.infer<typeof overpassSchema>['elements'][number];

function categoryOf(tags: Record<string, string>): PlaceCategory | undefined {
  return CATEGORY_IDS.find((c) => PLACE_CATEGORIES[c].osm.some(([k, v]) => tags[k] === v));
}

/** "italian;pizza" -> ["Italian", "Pizza"] */
function cuisines(tags: Record<string, string>): string[] {
  return (tags.cuisine ?? '')
    .split(';')
    .map((c) => c.trim().replace(/_/g, ' '))
    .filter(Boolean)
    .map((c) => c[0]!.toUpperCase() + c.slice(1));
}

/** How a place is labelled on its card when it isn't one of the standard categories. */
export interface PlaceKind {
  tag: string;
  label: string;
  emoji: string;
}

/**
 * Turns an Overpass element into a card, or undefined if it has no name or position.
 * `kind` labels places from a follow-up search (e.g. bowling alleys).
 */
export function toPlaceCard(
  element: OverpassElement,
  origin: GeoLocation,
  kind?: PlaceKind,
): Card | undefined {
  const { tags } = element;
  const position =
    element.lat !== undefined && element.lon !== undefined
      ? { lat: element.lat, lon: element.lon }
      : element.center;
  const category = categoryOf(tags);
  const { tag, emoji, label } =
    kind ?? (category && { tag: category, ...PLACE_CATEGORIES[category] }) ?? {};
  if (!tags.name || !position || !tag || !emoji || !label) return undefined;
  const cuisine = cuisines(tags);
  const meta: Record<string, string | number> = {
    distanceMeters: Math.round(distanceMeters(origin, position)),
    lat: position.lat,
    lon: position.lon,
  };
  if (tags.opening_hours) meta.openingHours = tags.opening_hours;
  if (cuisine.length) meta.cuisine = cuisine.join(', ');

  return {
    id: `osm-${element.type}-${element.id}`,
    title: tags.name,
    subtitle: [label, ...cuisine.slice(0, 2)].join(' · '),
    emoji,
    tags: [tag, ...cuisine.map((c) => c.toLowerCase().replace(/\s+/g, '-'))],
    link: tags.website ?? `https://www.openstreetmap.org/${element.type}/${element.id}`,
    meta,
    source: 'osm',
  };
}

export interface OverpassOptions {
  url: string;
  userAgent: string;
  fetch?: FetchFn;
  cacheTtlMs?: number;
}

/**
 * Real places nearby from OpenStreetMap via the Overpass API. No key needed; results are
 * cached per area for an hour, as the public instance's usage policy asks.
 */
export class OverpassPlacesProvider implements CardProvider {
  readonly deckId = 'places' as const;
  private readonly fetchFn: FetchFn;
  private readonly cache: TtlCache<Card[]>;

  constructor(private readonly options: OverpassOptions) {
    this.fetchFn = options.fetch ?? ((url, init) => fetch(url, init));
    this.cache = new TtlCache(options.cacheTtlMs ?? CACHE_TTL_MS);
  }

  isAvailable(): boolean {
    return true;
  }

  async getTags(): Promise<string[]> {
    return [...CATEGORY_IDS];
  }

  async getCards(options: DeckOptions): Promise<Card[]> {
    const location = options.location;
    if (!location) throw new Error('The places deck needs a location');
    const areaKey = `${location.lat.toFixed(3)},${location.lon.toFixed(3)},${location.radiusMeters}`;

    const query = options.placeQuery;
    if (query) {
      const kind = { tag: query.tag, label: query.label, emoji: query.emoji ?? '📍' };
      const cards = await this.cache.getOrLoad(`${areaKey},${query.tag}`, () =>
        this.fetchPlaces(location, buildTagQuery(location, query.tag), kind),
      );
      return cards.slice(0, options.limit ?? MAX_PLACES);
    }

    const requested = (options.tags ?? []).filter((t): t is PlaceCategory => t in PLACE_CATEGORIES);
    if (options.tags?.length && requested.length === 0) return [];

    // Every category is fetched once per area and filtered here, so changing the category
    // filter never costs another request. Rounded to ~100 m so nearby hosts share the cache.
    const all = await this.cache.getOrLoad(areaKey, () =>
      this.fetchPlaces(location, buildOverpassQuery(location, CATEGORY_IDS)),
    );
    const cards = (
      requested.length ? all.filter((c) => requested.some((cat) => c.tags.includes(cat))) : all
    ).slice(0, MAX_PLACES);
    return options.limit !== undefined ? cards.slice(0, options.limit) : cards;
  }

  private async fetchPlaces(
    location: GeoLocation,
    query: string,
    kind?: PlaceKind,
  ): Promise<Card[]> {
    const res = await this.fetchFn(this.options.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': this.options.userAgent,
      },
      body: new URLSearchParams({ data: query }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Overpass responded ${res.status}`);
    const { elements } = overpassSchema.parse(await res.json());

    const seen = new Set<string>();
    return elements
      .flatMap((el) => toPlaceCard(el, location, kind) ?? [])
      .filter((card) => Number(card.meta?.distanceMeters) <= location.radiusMeters)
      .filter((card) => !seen.has(card.id) && seen.add(card.id))
      .sort((a, b) => Number(a.meta?.distanceMeters) - Number(b.meta?.distanceMeters));
  }
}
