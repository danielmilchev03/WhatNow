import { z } from 'zod';
import { TtlCache } from './cache';
import type { FetchFn } from './providers/tmdb';

export interface GeocodeResult {
  lat: number;
  lon: number;
  /** e.g. "Sofia, Bulgaria" */
  label: string;
}

const nominatimSchema = z.array(
  z.object({
    lat: z.string(),
    lon: z.string(),
    display_name: z.string(),
  }),
);

/** "Sofia, Sredets, Sofia City, Bulgaria" -> "Sofia, Bulgaria" */
export function shortLabel(displayName: string): string {
  const parts = displayName
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 2) return parts.join(', ');
  return `${parts[0]}, ${parts[parts.length - 1]}`;
}

export interface GeocoderOptions {
  userAgent: string;
  url?: string;
  fetch?: FetchFn;
  /** Nominatim's usage policy allows at most one request per second. */
  minIntervalMs?: number;
  cacheTtlMs?: number;
}

/** "Sofia" -> coordinates, via OpenStreetMap Nominatim. Cached, and throttled to 1 request/s. */
export class Geocoder {
  private readonly fetchFn: FetchFn;
  private readonly cache: TtlCache<GeocodeResult | null>;
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(private readonly options: GeocoderOptions) {
    this.fetchFn = options.fetch ?? ((url, init) => fetch(url, init));
    this.cache = new TtlCache(options.cacheTtlMs ?? 24 * 60 * 60 * 1000);
  }

  geocode(query: string): Promise<GeocodeResult | null> {
    const q = query.trim().toLowerCase();
    return this.cache.getOrLoad(q, () => this.throttled(() => this.request(q)));
  }

  /** Runs requests one at a time, at least `minIntervalMs` apart. */
  private throttled<T>(run: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      const wait = this.lastRequestAt + (this.options.minIntervalMs ?? 1000) - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastRequestAt = Date.now();
      return run();
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async request(q: string): Promise<GeocodeResult | null> {
    const url = new URL(this.options.url ?? 'https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', q);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');
    url.searchParams.set('accept-language', 'en');
    const res = await this.fetchFn(url.toString(), {
      headers: { 'user-agent': this.options.userAgent, accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Nominatim responded ${res.status}`);
    const [first] = nominatimSchema.parse(await res.json());
    if (!first) return null;
    return {
      lat: Number(first.lat),
      lon: Number(first.lon),
      label: shortLabel(first.display_name),
    };
  }
}
