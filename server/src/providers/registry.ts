import type { Card, CardProvider, DeckId, DeckInfo, DeckOptions } from '@whatnow/shared';
import { collectTags } from './localJson';

/**
 * Card providers per deck, in priority order. The first available provider wins,
 * so an API-backed provider can sit in front of the local JSON fallback. If it fails,
 * the next available provider is used instead, so an API outage doesn't break a room.
 */
export class ProviderRegistry {
  private readonly providers = new Map<DeckId, CardProvider[]>();

  register(provider: CardProvider): this {
    const list = this.providers.get(provider.deckId) ?? [];
    this.providers.set(provider.deckId, [...list, provider]);
    return this;
  }

  get(deckId: DeckId): CardProvider | undefined {
    return this.available(deckId)[0];
  }

  list(): DeckInfo[] {
    return [...this.providers.entries()].map(([id, providers]): DeckInfo => {
      if (this.get(id)) return { id, available: true };
      // Report the reason of the most preferred provider, e.g. the API whose key is missing.
      return { id, available: false, reason: providers[0]?.unavailableReason?.() ?? 'NO_PROVIDER' };
    });
  }

  /** Cards from the first available provider that doesn't fail. Throws if none is available. */
  getCards(deckId: DeckId, options: DeckOptions): Promise<Card[]> {
    return this.firstSuccessful(deckId, (p) => p.getCards(options));
  }

  getTags(deckId: DeckId): Promise<string[]> {
    return this.firstSuccessful(deckId, async (p) =>
      p.getTags ? p.getTags() : collectTags(await p.getCards({})),
    );
  }

  private available(deckId: DeckId): CardProvider[] {
    return this.providers.get(deckId)?.filter((p) => p.isAvailable()) ?? [];
  }

  private async firstSuccessful<T>(
    deckId: DeckId,
    run: (p: CardProvider) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown = new Error(`No available provider for deck "${deckId}"`);
    for (const provider of this.available(deckId)) {
      try {
        return await run(provider);
      } catch (err) {
        console.warn(`[providers] ${deckId} provider failed, trying the next one`, err);
        lastError = err;
      }
    }
    throw lastError;
  }
}
