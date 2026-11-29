import type { PublicRoom } from '@whatnow/shared';

/** Card ids a next round would replay: matches first, then almost matches. Mirrors the server. */
export function nextRoundCardIds(room: Pick<PublicRoom, 'matches' | 'almostMatches'>): string[] {
  return [...new Set([...room.matches, ...room.almostMatches.map((a) => a.cardId)])];
}
