import type { Card, PublicRoom } from '@whatnow/shared';
import { isComboFinished } from './combo';
import { nextRoundCardIds } from './rounds';

/** How many matches go into the shared text when there's no single winner yet. */
export const MAX_SHARED_PICKS = 3;

/**
 * The cards worth sharing: a finished combo night's picks, otherwise the single winner if
 * there is one, otherwise the first matches.
 */
export function sharedPicks(
  room: Pick<PublicRoom, 'cards' | 'matches' | 'almostMatches' | 'combo'>,
): Card[] {
  if (room.combo && isComboFinished(room.combo)) return room.combo.picks.map((p) => p.card);
  const candidates = nextRoundCardIds(room);
  const ids = candidates.length === 1 ? candidates : room.matches.slice(0, MAX_SHARED_PICKS);
  return ids.flatMap((id) => room.cards.filter((c) => c.id === id));
}

/** "🎬 Inception + 🍕 Pizza" */
export function formatPicks(cards: Card[]): string {
  return cards.map((c) => (c.emoji ? `${c.emoji} ${c.title}` : c.title)).join(' + ');
}
