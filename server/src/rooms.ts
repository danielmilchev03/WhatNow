import {
  CUSTOM_CARDS_MAX,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type AlmostMatch,
  type Card,
  type DeckId,
  type DeckOptions,
  type ErrorCode,
  type GeoLocation,
  type Player,
  type PlayerProgress,
  type PublicRoom,
  type Room,
} from '@whatnow/shared';

/**
 * Room logic as pure functions: no sockets, no I/O, no mutation of inputs.
 * Every function returns a new Room, so callers (socket handlers, tests) decide what to store.
 */

export type RoomResult<T = Room> = { ok: true; value: T } | { ok: false; error: ErrorCode };

const ok = <T>(value: T): RoomResult<T> => ({ ok: true, value });
const fail = <T = Room>(error: ErrorCode): RoomResult<T> => ({ ok: false, error });

export type RandomFn = () => number;

export function generateRoomCode(
  isTaken: (code: string) => boolean,
  random: RandomFn = Math.random,
): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!isTaken(code)) return code;
  }
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Fisher-Yates shuffle that returns a new array. */
export function shuffle<T>(items: readonly T[], random: RandomFn = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

export function createRoom(params: {
  code: string;
  deckId: DeckId;
  options?: DeckOptions;
  host: { id: string; name: string };
  /** Decks for a combo night; the room starts with the first one. */
  combo?: readonly DeckId[];
}): Room {
  const combo = params.combo?.length
    ? { combo: { decks: [...params.combo], step: 0, picks: [] } }
    : {};
  return {
    ...combo,
    code: params.code,
    deckId: params.combo?.[0] ?? params.deckId,
    options: params.options ?? {},
    players: [{ id: params.host.id, name: params.host.name, isHost: true }],
    status: 'lobby',
    cards: [],
    votes: {},
    matches: [],
    round: 1,
  };
}

export function joinRoom(room: Room, player: { id: string; name: string }): RoomResult {
  if (room.status !== 'lobby') return fail('ROOM_ALREADY_STARTED');
  const nameTaken = room.players.some(
    (p) => p.name.toLocaleLowerCase() === player.name.toLocaleLowerCase(),
  );
  if (nameTaken) return fail('NAME_TAKEN');
  const newPlayer: Player = { id: player.id, name: player.name, isHost: false };
  return ok({ ...room, players: [...room.players, newPlayer] });
}

/** Host-only, lobby-only: sets the tag filter. Duplicates are dropped; an empty list means no filter. */
export function setRoomTags(room: Room, playerId: string, tags: string[]): RoomResult {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (room.status !== 'lobby') return fail('ROOM_ALREADY_STARTED');
  const options: DeckOptions = { ...room.options, tags: [...new Set(tags)] };
  if (options.tags?.length === 0) delete options.tags;
  return ok({ ...room, options });
}

/** Host-only, lobby-only: sets or clears (null) where to look for places. */
export function setRoomLocation(
  room: Room,
  playerId: string,
  location: GeoLocation | null,
): RoomResult {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (room.status !== 'lobby') return fail('ROOM_ALREADY_STARTED');
  const options: DeckOptions = { ...room.options };
  if (location) options.location = location;
  else delete options.location;
  return ok({ ...room, options });
}

/**
 * Host-only, lobby-only: adds or removes one custom deck card. Titles are trimmed; blanks,
 * duplicates (ignoring case) and cards beyond the limit are ignored.
 */
export function editCustomCards(
  room: Room,
  playerId: string,
  edit: { add?: string; remove?: string },
): RoomResult {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (room.status !== 'lobby') return fail('ROOM_ALREADY_STARTED');

  const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
  let cards = room.options.customCards ?? [];
  const remove = edit.remove?.trim();
  if (remove) cards = cards.filter((c) => !same(c, remove));
  const add = edit.add?.trim();
  if (add && cards.length < CUSTOM_CARDS_MAX && !cards.some((c) => same(c, add))) {
    cards = [...cards, add];
  }
  return ok({ ...room, options: { ...room.options, customCards: cards } });
}

/** Starts swiping with the given cards. The caller fetches and shuffles them, so order is fixed here. */
export function startRoom(room: Room, playerId: string, cards: Card[]): RoomResult {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (room.status !== 'lobby') return fail('ROOM_ALREADY_STARTED');
  if (cards.length === 0) return fail('NO_CARDS');
  return ok({ ...room, status: 'swiping', cards, votes: {}, matches: [] });
}

/** A card matches when every current player has liked it. */
export function isMatch(room: Room, cardId: string): boolean {
  const cardVotes = room.votes[cardId];
  if (!cardVotes || room.players.length === 0) return false;
  return room.players.every((p) => cardVotes[p.id] === true);
}

/** Card ids liked by every current player, in deck order. */
export function computeMatches(room: Room): string[] {
  return room.cards.filter((card) => isMatch(room, card.id)).map((card) => card.id);
}

/**
 * Cards liked by at least half of the current players but not by all of them,
 * most likes first (deck order for ties).
 */
export function computeAlmostMatches(room: Room): AlmostMatch[] {
  const total = room.players.length;
  if (total === 0) return [];
  return room.cards
    .map((card) => ({
      cardId: card.id,
      likes: room.players.filter((p) => room.votes[card.id]?.[p.id] === true).length,
    }))
    .filter(({ likes }) => likes > 0 && likes < total && likes * 2 >= total)
    .sort((a, b) => b.likes - a.likes);
}

/** True when every current player has voted on every card. */
export function isFinished(room: Room): boolean {
  return room.cards.every((card) =>
    room.players.every((p) => room.votes[card.id]?.[p.id] !== undefined),
  );
}

export function castVote(
  room: Room,
  playerId: string,
  cardId: string,
  like: boolean,
): RoomResult<{ room: Room; newMatch: boolean }> {
  if (!room.players.some((p) => p.id === playerId)) return fail('NOT_IN_ROOM');
  if (room.status !== 'swiping') return fail('NOT_SWIPING');
  if (!room.cards.some((c) => c.id === cardId)) return fail('UNKNOWN_CARD');
  if (room.votes[cardId]?.[playerId] !== undefined) return fail('ALREADY_VOTED');

  const votes = { ...room.votes, [cardId]: { ...room.votes[cardId], [playerId]: like } };
  let next: Room = { ...room, votes };

  const newMatch = !room.matches.includes(cardId) && isMatch(next, cardId);
  if (newMatch) next = { ...next, matches: [...next.matches, cardId] };
  if (isFinished(next)) next = { ...next, status: 'done' };

  return ok({ room: next, newMatch });
}

/**
 * Removes a player. The host role passes to the next player in join order, matches are
 * recomputed for the remaining players, and the room finishes if everyone left has voted on
 * everything. Returns `room: null` when the last player leaves, so the caller can delete it.
 */
export function leaveRoom(
  room: Room,
  playerId: string,
): RoomResult<{ room: Room | null; newMatches: string[] }> {
  if (!room.players.some((p) => p.id === playerId)) return fail('NOT_IN_ROOM');

  const remaining = room.players.filter((p) => p.id !== playerId);
  if (remaining.length === 0) return ok({ room: null, newMatches: [] });

  const players = remaining.some((p) => p.isHost)
    ? remaining
    : remaining.map((p, i) => ({ ...p, isHost: i === 0 }));

  // Drop the leaver's votes so counts (progress, almost matches) only reflect current players.
  const votes: Room['votes'] = {};
  for (const [cardId, cardVotes] of Object.entries(room.votes)) {
    const { [playerId]: _removed, ...rest } = cardVotes;
    votes[cardId] = rest;
  }

  let next: Room = { ...room, players, votes };
  if (room.status === 'lobby') return ok({ room: next, newMatches: [] });

  const newMatches = computeMatches(next).filter((id) => !room.matches.includes(id));
  next = { ...next, matches: [...room.matches, ...newMatches] };
  if (next.status === 'swiping' && isFinished(next)) next = { ...next, status: 'done' };
  return ok({ room: next, newMatches });
}

/** Cards for the next round: the matches, then the almost matches (most likes first). */
export function nextRoundCards(room: Room): Card[] {
  const ids = [...room.matches, ...computeAlmostMatches(room).map((a) => a.cardId)];
  return [...new Set(ids)].flatMap((id) => room.cards.filter((c) => c.id === id));
}

/**
 * Host-only, once a round is done: starts a new round with only the cards that did well,
 * so a group can narrow things down to a single winner.
 */
export function startNextRound(room: Room, playerId: string): RoomResult {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (room.status !== 'done') return fail('ROUND_NOT_FINISHED');
  const cards = nextRoundCards(room);
  if (cards.length < 2) return fail('NOTHING_TO_NARROW');
  return ok({ ...room, status: 'swiping', cards, votes: {}, matches: [], round: room.round + 1 });
}

/** `key=value` OpenStreetMap tags that a card may carry in `meta.placeQuery`. */
export const PLACE_QUERY_PATTERN = /^[a-z_:]+=[a-z0-9_]+$/;

/**
 * Host-only, once a round is done: turns a matched card that has a `meta.placeQuery`
 * (e.g. bowling) into a places round for the same players, back in the lobby so the
 * host can pick a location. A location from an earlier places round is kept.
 */
export function startPlaceFollowUp(room: Room, playerId: string, cardId: string): RoomResult {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (room.status !== 'done') return fail('ROUND_NOT_FINISHED');
  const card = room.cards.find((c) => c.id === cardId);
  const tag = card?.meta?.placeQuery;
  if (!card || !room.matches.includes(cardId) || typeof tag !== 'string') {
    return fail('NO_PLACE_FOR_CARD');
  }
  if (!PLACE_QUERY_PATTERN.test(tag)) return fail('NO_PLACE_FOR_CARD');

  const options: DeckOptions = {
    placeQuery: { tag, label: card.title, ...(card.emoji ? { emoji: card.emoji } : {}) },
  };
  if (room.options.location) options.location = room.options.location;
  return ok({
    ...room,
    deckId: 'places',
    options,
    status: 'lobby',
    cards: [],
    votes: {},
    matches: [],
    round: 1,
  });
}

/**
 * Combo night, host-only, once a step is done: keeps the chosen card (a match or an almost
 * match). Returns the deck to play next, or `null` when that was the last step and the
 * plan for tonight is complete.
 */
export function pickComboCard(
  room: Room,
  playerId: string,
  cardId: string,
): RoomResult<{ room: Room; nextDeck: DeckId | null }> {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return fail('NOT_IN_ROOM');
  if (!player.isHost) return fail('NOT_HOST');
  if (!room.combo || room.combo.step >= room.combo.decks.length) return fail('NOT_A_COMBO');
  if (room.status !== 'done') return fail('ROUND_NOT_FINISHED');
  const card = room.cards.find((c) => c.id === cardId);
  if (!card || !nextRoundCards(room).some((c) => c.id === cardId)) return fail('UNKNOWN_CARD');

  const step = room.combo.step + 1;
  const combo = {
    ...room.combo,
    step,
    picks: [...room.combo.picks, { deckId: room.deckId, card }],
  };
  return ok({ room: { ...room, combo }, nextDeck: combo.decks[step] ?? null });
}

/** Combo night: starts the next deck with freshly loaded cards, for the same players. */
export function startComboStep(room: Room, deckId: DeckId, cards: Card[]): RoomResult {
  if (!room.combo) return fail('NOT_A_COMBO');
  if (cards.length === 0) return fail('NO_CARDS');
  return ok({
    ...room,
    deckId,
    // Tag filters belong to one deck, so they don't carry over.
    options: {},
    status: 'swiping',
    cards,
    votes: {},
    matches: [],
    round: 1,
  });
}

/** How many current cards each player has voted on, in `players` order. Counts only, never votes. */
export function computeProgress(room: Room): PlayerProgress[] {
  return room.players.map((p) => ({
    playerId: p.id,
    voted: room.cards.filter((card) => room.votes[card.id]?.[p.id] !== undefined).length,
  }));
}

/**
 * The room as one player is allowed to see it: other players' votes are left out.
 * Like counts are aggregates, but they would still reveal votes mid-game, so they wait for 'done'.
 */
export function toPublicRoom(room: Room, playerId: string): PublicRoom {
  const myVotes: Record<string, boolean> = {};
  for (const [cardId, cardVotes] of Object.entries(room.votes)) {
    const vote = cardVotes[playerId];
    if (vote !== undefined) myVotes[cardId] = vote;
  }
  return {
    code: room.code,
    deckId: room.deckId,
    options: room.options,
    players: room.players,
    status: room.status,
    cards: room.cards,
    matches: room.matches,
    round: room.round,
    ...(room.combo ? { combo: room.combo } : {}),
    almostMatches: room.status === 'done' ? computeAlmostMatches(room) : [],
    progress: computeProgress(room),
    selfId: playerId,
    myVotes,
  };
}
