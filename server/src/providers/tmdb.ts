import { z, type ZodType } from 'zod';
import type { Card, CardProvider, DeckId, DeckOptions } from '@whatnow/shared';
import { TtlCache } from '../cache';

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const API_URL = 'https://api.themoviedb.org/3';
const IMAGE_URL = 'https://image.tmdb.org/t/p/w500';
const SITE_URL = 'https://www.themoviedb.org';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DESCRIPTION_MAX_LENGTH = 220;

export interface TmdbClientOptions {
  /** A v3 API key or a v4 "API Read Access Token"; both come from the TMDB settings page. */
  apiKey: string | undefined;
  fetch?: FetchFn;
  language?: string;
  cacheTtlMs?: number;
}

/** Minimal TMDB API client: authenticated, validated and cached GET requests. */
export class TmdbClient {
  private readonly fetchFn: FetchFn;
  private readonly cache: TtlCache<unknown>;
  readonly language: string;

  constructor(private readonly options: TmdbClientOptions) {
    this.fetchFn = options.fetch ?? ((url, init) => fetch(url, init));
    this.cache = new TtlCache(options.cacheTtlMs ?? CACHE_TTL_MS);
    this.language = options.language ?? 'en-US';
  }

  get hasKey(): boolean {
    return Boolean(this.options.apiKey);
  }

  get<T>(path: string, params: Record<string, string | number>, schema: ZodType<T>): Promise<T> {
    const apiKey = this.options.apiKey;
    if (!apiKey) return Promise.reject(new Error('TMDB_API_KEY is not set'));

    // v4 read tokens are JWTs; v3 keys are short hex strings sent as a query parameter.
    const isReadToken = apiKey.startsWith('eyJ');
    const query = new URLSearchParams({ language: this.language });
    for (const [k, v] of Object.entries(params)) query.set(k, String(v));
    const url = `${API_URL}${path}?${query}`;

    return this.cache.getOrLoad(url, async () => {
      const res = await this.fetchFn(isReadToken ? url : `${url}&api_key=${apiKey}`, {
        headers: {
          accept: 'application/json',
          ...(isReadToken ? { authorization: `Bearer ${apiKey}` } : {}),
        },
      });
      if (!res.ok) throw new Error(`TMDB ${path} responded ${res.status}`);
      return schema.parse(await res.json());
    }) as Promise<T>;
  }
}

const genreListSchema = z.object({
  genres: z.array(z.object({ id: z.number(), name: z.string() })),
});

const discoverSchema = z.object({
  results: z.array(
    z.object({
      id: z.number(),
      title: z.string().optional(),
      name: z.string().optional(),
      overview: z.string().optional(),
      poster_path: z.string().nullish(),
      genre_ids: z.array(z.number()).default([]),
      release_date: z.string().optional(),
      first_air_date: z.string().optional(),
      vote_average: z.number().optional(),
    }),
  ),
});

type DiscoverResult = z.infer<typeof discoverSchema>['results'][number];

/** "Science Fiction" -> "science-fiction", "Action & Adventure" -> "action-and-adventure" */
export function genreSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export type TmdbMediaType = 'movie' | 'tv';

export interface TmdbDiscoverOptions {
  deckId: DeckId;
  media: TmdbMediaType;
  emoji: string;
  /** Result pages to fetch (20 cards each). */
  pages?: number;
}

/** A deck of popular movies or TV shows from TMDB `discover`, filtered by genre tags. */
export class TmdbDiscoverProvider implements CardProvider {
  readonly deckId: DeckId;

  constructor(
    private readonly client: TmdbClient,
    private readonly options: TmdbDiscoverOptions,
  ) {
    this.deckId = options.deckId;
  }

  isAvailable(): boolean {
    return this.client.hasKey;
  }

  async getTags(): Promise<string[]> {
    const genres = await this.genres();
    return [...genres.values()].map(genreSlug).sort((a, b) => a.localeCompare(b));
  }

  async getCards(options: DeckOptions): Promise<Card[]> {
    const genres = await this.genres();
    const idBySlug = new Map([...genres].map(([id, name]) => [genreSlug(name), id]));
    const genreIds = (options.tags ?? []).flatMap((tag) => idBySlug.get(tag) ?? []);
    // A filter that names only unknown genres matches nothing, rather than everything.
    if (options.tags?.length && genreIds.length === 0) return [];

    const pages = await Promise.all(
      Array.from({ length: this.options.pages ?? 2 }, (_, i) =>
        this.client.get(
          `/discover/${this.options.media}`,
          {
            sort_by: 'popularity.desc',
            include_adult: 'false',
            'vote_count.gte': 100,
            page: i + 1,
            ...(genreIds.length ? { with_genres: genreIds.join('|') } : {}),
          },
          discoverSchema,
        ),
      ),
    );

    const seen = new Set<number>();
    const cards = pages
      .flatMap((page) => page.results)
      .filter((r) => !seen.has(r.id) && seen.add(r.id))
      .map((r) => this.toCard(r, genres));
    return options.limit !== undefined ? cards.slice(0, options.limit) : cards;
  }

  private async genres(): Promise<Map<number, string>> {
    const { genres } = await this.client.get(
      `/genre/${this.options.media}/list`,
      {},
      genreListSchema,
    );
    return new Map(genres.map((g) => [g.id, g.name]));
  }

  private toCard(result: DiscoverResult, genres: Map<number, string>): Card {
    const { media, emoji } = this.options;
    const title = result.title ?? result.name ?? '?';
    const year = (result.release_date ?? result.first_air_date ?? '').slice(0, 4);
    const genreNames = result.genre_ids.flatMap((id) => genres.get(id) ?? []);
    const meta: Record<string, string | number> = { tmdbId: result.id };
    if (year) meta.year = Number(year);
    if (result.vote_average) meta.rating = Math.round(result.vote_average * 10) / 10;

    return {
      id: `tmdb-${media}-${result.id}`,
      title,
      subtitle: [year, genreNames[0]].filter(Boolean).join(' · ') || undefined,
      description: result.overview ? truncate(result.overview, DESCRIPTION_MAX_LENGTH) : undefined,
      emoji,
      imageUrl: result.poster_path ? `${IMAGE_URL}${result.poster_path}` : undefined,
      tags: genreNames.map(genreSlug),
      link: `${SITE_URL}/${media}/${result.id}`,
      meta,
      source: 'tmdb',
    };
  }
}
