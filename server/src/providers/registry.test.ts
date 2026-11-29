import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card, CardProvider } from '@whatnow/shared';
import { ProviderRegistry } from './registry';

const card = (id: string, tags: string[] = []): Card => ({ id, title: id, tags, source: 'local' });

function provider(overrides: Partial<CardProvider> = {}): CardProvider {
  return {
    deckId: 'movies',
    isAvailable: () => true,
    getCards: async () => [card('local', ['drama'])],
    ...overrides,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('ProviderRegistry', () => {
  it('uses the first available provider', async () => {
    const registry = new ProviderRegistry()
      .register(provider({ isAvailable: () => false, getCards: async () => [card('api')] }))
      .register(provider());
    expect((await registry.getCards('movies', {})).map((c) => c.id)).toEqual(['local']);
  });

  it('falls back to the next provider when one fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const registry = new ProviderRegistry()
      .register(provider({ getCards: () => Promise.reject(new Error('API down')) }))
      .register(provider());
    expect((await registry.getCards('movies', {})).map((c) => c.id)).toEqual(['local']);
  });

  it('throws when every provider fails or none is available', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = new ProviderRegistry().register(
      provider({ getCards: () => Promise.reject(new Error('API down')) }),
    );
    await expect(failing.getCards('movies', {})).rejects.toThrow('API down');
    await expect(new ProviderRegistry().getCards('movies', {})).rejects.toThrow();
  });

  it('uses getTags when the provider has it, and collects tags otherwise', async () => {
    const withTags = new ProviderRegistry().register(provider({ getTags: async () => ['x'] }));
    expect(await withTags.getTags('movies')).toEqual(['x']);
    expect(await new ProviderRegistry().register(provider()).getTags('movies')).toEqual(['drama']);
  });

  it('lists decks with their availability and the reason when unavailable', () => {
    const registry = new ProviderRegistry()
      .register(provider())
      .register(provider({ deckId: 'places', isAvailable: () => false }))
      .register(
        provider({
          deckId: 'tv',
          isAvailable: () => false,
          unavailableReason: () => 'MISSING_API_KEY',
        }),
      );
    expect(registry.list()).toEqual([
      { id: 'movies', available: true },
      { id: 'places', available: false, reason: 'NO_PROVIDER' },
      { id: 'tv', available: false, reason: 'MISSING_API_KEY' },
    ]);
  });
});
