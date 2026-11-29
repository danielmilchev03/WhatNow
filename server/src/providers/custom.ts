import type { Card, CardProvider, DeckOptions } from '@whatnow/shared';

/** The custom deck: cards are whatever the host typed in the lobby (`options.customCards`). */
export class CustomDeckProvider implements CardProvider {
  readonly deckId = 'custom' as const;

  isAvailable(): boolean {
    return true;
  }

  async getTags(): Promise<string[]> {
    return [];
  }

  async getCards(options: DeckOptions): Promise<Card[]> {
    return (options.customCards ?? []).map((title, i) => ({
      id: `custom-${i}`,
      title,
      emoji: '✏️',
      tags: [],
      source: 'custom',
    }));
  }
}
