import type { DeckId, DeckInfo } from '@whatnow/shared';

/** Keeps the current choice if it's available, otherwise picks the first available deck. */
export function pickDeck(decks: DeckInfo[], current: DeckId): DeckId {
  if (decks.some((d) => d.id === current && d.available)) return current;
  return decks.find((d) => d.available)?.id ?? current;
}
