import { describe, expect, it, vi } from 'vitest';
import {
  TmdbClient,
  TmdbDiscoverProvider,
  genreSlug,
  mapWithConcurrency,
  type FetchFn,
} from './tmdb';

const GENRES = {
  genres: [
    { id: 28, name: 'Action' },
    { id: 35, name: 'Comedy' },
    { id: 878, name: 'Science Fiction' },
  ],
};

const discoverPage = (page: number) => ({
  page,
  results: [
    {
      id: 27205 + page,
      title: `Inception ${page}`,
      overview: 'A thief who steals secrets through dreams. '.repeat(10),
      poster_path: '/poster.jpg',
      genre_ids: [878, 28],
      release_date: '2010-07-15',
      vote_average: 8.369,
    },
    { id: 1, title: 'Duplicate', genre_ids: [35], poster_path: null },
  ],
});

/** Fake TMDB: answers by path and records every requested URL. */
function fakeTmdb() {
  const fetchFn = vi.fn<FetchFn>(async (url) => {
    const { pathname, searchParams } = new URL(url);
    const body = pathname.endsWith('/genre/movie/list')
      ? GENRES
      : discoverPage(Number(searchParams.get('page')));
    return new Response(JSON.stringify(body), { status: 200 });
  });
  return fetchFn;
}

function provider(fetchFn: FetchFn, apiKey = 'abc123') {
  const client = new TmdbClient({ apiKey, fetch: fetchFn });
  return new TmdbDiscoverProvider(client, { deckId: 'movies', media: 'movie', emoji: '🎬' });
}

describe('genreSlug', () => {
  it('makes URL-style tags from genre names', () => {
    expect(genreSlug('Science Fiction')).toBe('science-fiction');
    expect(genreSlug('Action & Adventure')).toBe('action-and-adventure');
  });
});

describe('TmdbDiscoverProvider', () => {
  it('is only available with an API key', () => {
    expect(provider(fakeTmdb()).isAvailable()).toBe(true);
    expect(provider(fakeTmdb(), '').isAvailable()).toBe(false);
  });

  it('maps popular movies to cards with posters, genres and ratings', async () => {
    const cards = await provider(fakeTmdb()).getCards({});
    expect(cards[0]).toMatchObject({
      id: 'tmdb-movie-27206',
      title: 'Inception 1',
      subtitle: '2010 · Science Fiction',
      emoji: '🎬',
      imageUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      tags: ['science-fiction', 'action'],
      link: 'https://www.themoviedb.org/movie/27206',
      meta: { tmdbId: 27206, year: 2010, rating: 8.4 },
      source: 'tmdb',
    });
    expect(cards[0]!.description!.length).toBeLessThanOrEqual(220);
    expect(cards[0]!.description!.endsWith('…')).toBe(true);
  });

  it('fetches two pages and drops duplicates', async () => {
    const fetchFn = fakeTmdb();
    const cards = await provider(fetchFn).getCards({});
    expect(cards.map((c) => c.id)).toEqual([
      'tmdb-movie-27206',
      'tmdb-movie-1',
      'tmdb-movie-27207',
    ]);
    expect(cards[1]!.imageUrl).toBeUndefined();
  });

  it('maps tag filters to TMDB genre ids (any of them)', async () => {
    const fetchFn = fakeTmdb();
    await provider(fetchFn).getCards({ tags: ['comedy', 'science-fiction'] });
    const discoverUrl = fetchFn.mock.calls
      .map(([url]) => new URL(url))
      .find((u) => u.pathname.includes('discover'))!;
    expect(discoverUrl.searchParams.get('with_genres')).toBe('35|878');
    expect(discoverUrl.searchParams.get('sort_by')).toBe('popularity.desc');
    expect(discoverUrl.searchParams.get('include_adult')).toBe('false');
  });

  it('returns nothing for a filter with only unknown genres', async () => {
    expect(await provider(fakeTmdb()).getCards({ tags: ['sci-fi'] })).toEqual([]);
  });

  it('applies the limit', async () => {
    expect(await provider(fakeTmdb()).getCards({ limit: 1 })).toHaveLength(1);
  });

  it('lists genres as sorted tags', async () => {
    expect(await provider(fakeTmdb()).getTags()).toEqual(['action', 'comedy', 'science-fiction']);
  });

  it('caches responses', async () => {
    const fetchFn = fakeTmdb();
    const p = provider(fetchFn);
    await p.getCards({});
    const calls = fetchFn.mock.calls.length;
    await p.getCards({});
    expect(fetchFn.mock.calls.length).toBe(calls);
  });

  it('sends a v3 key as a query parameter and a v4 token as a bearer header', async () => {
    const v3 = fakeTmdb();
    await provider(v3, 'abc123').getTags();
    expect(v3.mock.calls[0]![0]).toContain('api_key=abc123');

    const v4 = fakeTmdb();
    await provider(v4, 'eyJhbGciOi.token').getTags();
    expect(v4.mock.calls[0]![0]).not.toContain('api_key');
    expect(v4.mock.calls[0]![1]?.headers).toMatchObject({
      authorization: 'Bearer eyJhbGciOi.token',
    });
  });

  it('fails on HTTP errors so the registry can fall back to local data', async () => {
    const failing: FetchFn = async () => new Response('nope', { status: 401 });
    await expect(provider(failing).getCards({})).rejects.toThrow('401');
  });
});

describe('where to watch', () => {
  function fakeWithProviders(failFor?: number) {
    return vi.fn<FetchFn>(async (url) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/genre/movie/list')) return Response.json(GENRES);
      const watch = pathname.match(/\/movie\/(\d+)\/watch\/providers$/);
      if (watch) {
        if (Number(watch[1]) === failFor) return new Response('oops', { status: 500 });
        return Response.json({
          results: {
            BG: { flatrate: [{ provider_name: 'Netflix' }, { provider_name: 'HBO Max' }] },
            US: { flatrate: [{ provider_name: 'Hulu' }] },
          },
        });
      }
      return Response.json(discoverPage(Number(searchParams.get('page'))));
    });
  }

  const withRegion = (fetchFn: FetchFn, region?: string) =>
    new TmdbDiscoverProvider(new TmdbClient({ apiKey: 'abc123', fetch: fetchFn }), {
      deckId: 'movies',
      media: 'movie',
      emoji: '🎬',
      region,
    });

  it('adds subscription services for the region', async () => {
    const cards = await withRegion(fakeWithProviders(), 'BG').getCards({ limit: 1 });
    expect(cards[0]!.meta).toMatchObject({ watchProviders: 'Netflix, HBO Max', watchRegion: 'BG' });
  });

  it('lets the deck options override the region', async () => {
    const cards = await withRegion(fakeWithProviders(), 'BG').getCards({ limit: 1, region: 'us' });
    expect(cards[0]!.meta?.watchProviders).toBe('Hulu');
  });

  it('skips the lookup without a region', async () => {
    const fetchFn = fakeWithProviders();
    const cards = await withRegion(fetchFn).getCards({ limit: 1 });
    expect(cards[0]!.meta?.watchProviders).toBeUndefined();
    expect(fetchFn.mock.calls.some(([url]) => url.includes('watch/providers'))).toBe(false);
  });

  it('keeps a card when its lookup fails', async () => {
    const cards = await withRegion(fakeWithProviders(27206), 'BG').getCards({});
    expect(cards.find((c) => c.id === 'tmdb-movie-27206')!.meta?.watchProviders).toBeUndefined();
    expect(cards.find((c) => c.id === 'tmdb-movie-1')!.meta?.watchProviders).toBe(
      'Netflix, HBO Max',
    );
  });

  it('only looks up the cards it returns', async () => {
    const fetchFn = fakeWithProviders();
    await withRegion(fetchFn, 'BG').getCards({ limit: 2 });
    expect(fetchFn.mock.calls.filter(([url]) => url.includes('watch/providers'))).toHaveLength(2);
  });
});

describe('mapWithConcurrency', () => {
  it('keeps order and never runs more than the limit at once', async () => {
    let running = 0;
    let peak = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n * 10;
    });
    expect(result).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBe(2);
  });
});

describe('TV shows', () => {
  it('uses discover/tv, the TV genre list and show names', async () => {
    const fetchFn = vi.fn<FetchFn>(async (url) => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/genre/tv/list')) {
        return Response.json({ genres: [{ id: 10759, name: 'Action & Adventure' }] });
      }
      expect(pathname).toBe('/3/discover/tv');
      return Response.json({
        results: [
          { id: 1399, name: 'Game of Thrones', first_air_date: '2011-04-17', genre_ids: [10759] },
        ],
      });
    });
    const tv = new TmdbDiscoverProvider(new TmdbClient({ apiKey: 'abc123', fetch: fetchFn }), {
      deckId: 'tv',
      media: 'tv',
      emoji: '📺',
      pages: 1,
    });
    const [card] = await tv.getCards({ tags: ['action-and-adventure'] });
    expect(card).toMatchObject({
      id: 'tmdb-tv-1399',
      title: 'Game of Thrones',
      subtitle: '2011 · Action & Adventure',
      emoji: '📺',
      tags: ['action-and-adventure'],
      link: 'https://www.themoviedb.org/tv/1399',
    });
  });
});
