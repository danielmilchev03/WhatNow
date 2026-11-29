import type { DeckId, DeckOptions, ErrorCode, GeoLocation, PublicRoom } from './types';

export interface CreateRoomPayload {
  deckId: DeckId;
  name: string;
  options?: DeckOptions;
  /** Play `COMBO_DECKS` in sequence instead of a single deck (`deckId` is ignored). */
  combo?: boolean;
}

export interface JoinRoomPayload {
  code: string;
  name: string;
}

export interface RoomOptionsPayload {
  /** Only cards with at least one of these tags are dealt. Empty means every card. */
  tags?: string[];
  /** Where to look for places; null clears it. */
  location?: GeoLocation | null;
  /**
   * Custom deck: add or remove one card. Single operations rather than the whole list, so
   * quick edits can't overwrite each other while the previous one is still in flight.
   */
  addCustomCard?: string;
  removeCustomCard?: string;
}

export interface RejoinPayload {
  code: string;
  playerId: string;
}

export interface VotePayload {
  cardId: string;
  like: boolean;
}

export interface ErrorPayload {
  code: ErrorCode;
  /** English, for logs only. The UI translates `code`. */
  message: string;
}

export interface ClientToServerEvents {
  'room:create': (payload: CreateRoomPayload) => void;
  'room:join': (payload: JoinRoomPayload) => void;
  /** Re-attaches a new connection to a player who is still in the room (e.g. after a reload). */
  'room:rejoin': (payload: RejoinPayload) => void;
  /** Host only, in the lobby. */
  'room:options': (payload: RoomOptionsPayload) => void;
  /** Host only. */
  'room:start': () => void;
  'card:vote': (payload: VotePayload) => void;
  'room:leave': () => void;
  /** Host only, when the round is done: replays just the matches and almost matches. */
  'room:nextRound': () => void;
  /** Host only, combo night, when the step is done: keep this card and go to the next deck. */
  'room:comboPick': (payload: { cardId: string }) => void;
  /** Host only, when the round is done: look for a place nearby for a matched card. */
  'room:findPlace': (payload: { cardId: string }) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: PublicRoom) => void;
  match: (payload: { cardId: string }) => void;
  error: (payload: ErrorPayload) => void;
}
