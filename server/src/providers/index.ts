import { LocalJsonProvider } from './localJson';
import { ProviderRegistry } from './registry';
import { TmdbClient, TmdbDiscoverProvider, type FetchFn } from './tmdb';

export interface RegistryOptions {
  /** Enables TMDB-backed decks; without it every deck uses local JSON. */
  tmdbApiKey?: string;
  /** Country for "where to watch" on TMDB cards. */
  region?: string;
  fetch?: FetchFn;
}

/** API-backed providers first; local JSON last, as the always-available fallback. */
export function createDefaultRegistry(options: RegistryOptions = {}): ProviderRegistry {
  const tmdb = new TmdbClient({ apiKey: options.tmdbApiKey, fetch: options.fetch });
  return new ProviderRegistry()
    .register(
      new TmdbDiscoverProvider(tmdb, {
        deckId: 'movies',
        media: 'movie',
        emoji: '🎬',
        region: options.region,
      }),
    )
    .register(new LocalJsonProvider('movies'))
    .register(
      new TmdbDiscoverProvider(tmdb, {
        deckId: 'tv',
        media: 'tv',
        emoji: '📺',
        region: options.region,
      }),
    )
    .register(new LocalJsonProvider('tv'))
    .register(new LocalJsonProvider('activities'))
    .register(new LocalJsonProvider('food'));
}

export { LocalJsonProvider, collectTags, filterCards } from './localJson';
export { ProviderRegistry } from './registry';
export { TmdbClient, TmdbDiscoverProvider } from './tmdb';
