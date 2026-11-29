import { describe, expect, it } from 'vitest';
import { ROOM_CODE_ALPHABET, type Card, type Room } from '@whatnow/shared';
import {
  castVote,
  editCustomCards,
  computeAlmostMatches,
  computeMatches,
  computeProgress,
  createRoom,
  generateRoomCode,
  isFinished,
  joinRoom,
  leaveRoom,
  normalizeRoomCode,
  pickComboCard,
  setRoomLocation,
  setRoomTags,
  nextRoundCards,
  shuffle,
  startComboStep,
  startNextRound,
  startPlaceFollowUp,
  startRoom,
  toPublicRoom,
  type RoomResult,
} from './rooms';

const card = (id: string): Card => ({ id, title: id, tags: [], source: 'local' });
const CARDS = [card('a'), card('b'), card('c')];

function unwrap<T>(result: RoomResult<T>): T {
  if (!result.ok) throw new Error(`Expected ok, got ${result.error}`);
  return result.value;
}

function lobby(): Room {
  const room = createRoom({ code: 'ABCD', deckId: 'movies', host: { id: 'p1', name: 'Ana' } });
  return unwrap(joinRoom(room, { id: 'p2', name: 'Ivan' }));
}

function swiping(): Room {
  return unwrap(startRoom(lobby(), 'p1', CARDS));
}

function vote(room: Room, playerId: string, cardId: string, like: boolean): Room {
  return unwrap(castVote(room, playerId, cardId, like)).room;
}

describe('generateRoomCode', () => {
  it('makes a 4-letter code from the unambiguous alphabet', () => {
    const code = generateRoomCode(() => false);
    expect(code).toMatch(/^[A-Z]{4}$/);
    for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch);
  });

  it('retries until it finds a free code', () => {
    const taken = new Set(['AAAA']);
    const values = [0, 0, 0, 0, 0.99, 0.99, 0.99, 0.99];
    const code = generateRoomCode(
      (c) => taken.has(c),
      () => values.shift() ?? 0,
    );
    expect(code).toBe('ZZZZ');
  });
});

describe('normalizeRoomCode', () => {
  it('trims and upper-cases', () => {
    expect(normalizeRoomCode('  ktvz ')).toBe('KTVZ');
  });
});

describe('shuffle', () => {
  it('keeps every item and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5];
    const result = shuffle(input, () => 0.3);
    expect(result).toHaveLength(5);
    expect([...result].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });

  it('is deterministic for the same random source', () => {
    expect(shuffle([1, 2, 3, 4], () => 0.5)).toEqual(shuffle([1, 2, 3, 4], () => 0.5));
  });
});

describe('createRoom', () => {
  it('creates a lobby with the host as the only player', () => {
    const room = createRoom({ code: 'ABCD', deckId: 'movies', host: { id: 'p1', name: 'Ana' } });
    expect(room.status).toBe('lobby');
    expect(room.players).toEqual([{ id: 'p1', name: 'Ana', isHost: true }]);
    expect(room.options).toEqual({});
  });
});

describe('joinRoom', () => {
  it('adds a non-host player', () => {
    expect(lobby().players[1]).toEqual({ id: 'p2', name: 'Ivan', isHost: false });
  });

  it('rejects a name already in the room, ignoring case', () => {
    expect(joinRoom(lobby(), { id: 'p3', name: 'ana' })).toEqual({
      ok: false,
      error: 'NAME_TAKEN',
    });
  });

  it('rejects joining after the start', () => {
    expect(joinRoom(swiping(), { id: 'p3', name: 'Maria' })).toEqual({
      ok: false,
      error: 'ROOM_ALREADY_STARTED',
    });
  });
});

describe('setRoomTags', () => {
  it('lets the host set a de-duplicated tag filter', () => {
    const room = unwrap(setRoomTags(lobby(), 'p1', ['drama', 'comedy', 'drama']));
    expect(room.options.tags).toEqual(['drama', 'comedy']);
  });

  it('removes the filter when given no tags', () => {
    const filtered = unwrap(setRoomTags(lobby(), 'p1', ['drama']));
    expect(unwrap(setRoomTags(filtered, 'p1', [])).options).toEqual({});
  });

  it('keeps other options', () => {
    const room: Room = { ...lobby(), options: { limit: 10 } };
    expect(unwrap(setRoomTags(room, 'p1', ['drama'])).options).toEqual({
      limit: 10,
      tags: ['drama'],
    });
  });

  it('only lets the host change filters, and only in the lobby', () => {
    expect(setRoomTags(lobby(), 'p2', ['drama'])).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(setRoomTags(lobby(), 'nobody', ['drama'])).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
    expect(setRoomTags(swiping(), 'p1', ['drama'])).toEqual({
      ok: false,
      error: 'ROOM_ALREADY_STARTED',
    });
  });
});

describe('setRoomLocation', () => {
  const sofia = { lat: 42.7, lon: 23.32, radiusMeters: 1000, label: 'Sofia' };

  it('sets and clears the location, keeping other options', () => {
    const room = unwrap(setRoomTags(lobby(), 'p1', ['cafe']));
    const located = unwrap(setRoomLocation(room, 'p1', sofia));
    expect(located.options).toEqual({ tags: ['cafe'], location: sofia });
    expect(unwrap(setRoomLocation(located, 'p1', null)).options).toEqual({ tags: ['cafe'] });
  });

  it('only lets the host change it, and only in the lobby', () => {
    expect(setRoomLocation(lobby(), 'p2', sofia)).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(setRoomLocation(swiping(), 'p1', sofia)).toEqual({
      ok: false,
      error: 'ROOM_ALREADY_STARTED',
    });
  });
});

describe('editCustomCards', () => {
  it('adds trimmed cards and ignores blanks and duplicates', () => {
    let room = lobby();
    for (const add of [' Pizza ', '   ', 'pizza', 'Walk']) {
      room = unwrap(editCustomCards(room, 'p1', { add }));
    }
    expect(room.options.customCards).toEqual(['Pizza', 'Walk']);
  });

  it('removes a card by title, ignoring case', () => {
    let room = unwrap(editCustomCards(lobby(), 'p1', { add: 'Pizza' }));
    room = unwrap(editCustomCards(room, 'p1', { add: 'Walk' }));
    room = unwrap(editCustomCards(room, 'p1', { remove: 'PIZZA' }));
    expect(room.options.customCards).toEqual(['Walk']);
  });

  it('stops at the card limit', () => {
    let room = lobby();
    for (let i = 0; i < 55; i++) room = unwrap(editCustomCards(room, 'p1', { add: `Card ${i}` }));
    expect(room.options.customCards).toHaveLength(50);
  });

  it('only lets the host change them, and only in the lobby', () => {
    expect(editCustomCards(lobby(), 'p2', { add: 'A' })).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(editCustomCards(swiping(), 'p1', { add: 'A' })).toEqual({
      ok: false,
      error: 'ROOM_ALREADY_STARTED',
    });
  });
});

describe('startRoom', () => {
  it('starts swiping with the given cards in the given order', () => {
    const room = swiping();
    expect(room.status).toBe('swiping');
    expect(room.cards.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('only lets the host start', () => {
    expect(startRoom(lobby(), 'p2', CARDS)).toEqual({ ok: false, error: 'NOT_HOST' });
  });

  it('rejects players who are not in the room', () => {
    expect(startRoom(lobby(), 'nobody', CARDS)).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
  });

  it('rejects starting twice', () => {
    expect(startRoom(swiping(), 'p1', CARDS)).toEqual({ ok: false, error: 'ROOM_ALREADY_STARTED' });
  });

  it('rejects an empty deck', () => {
    expect(startRoom(lobby(), 'p1', [])).toEqual({ ok: false, error: 'NO_CARDS' });
  });
});

describe('castVote', () => {
  it('records a vote without a match while others have not voted', () => {
    const result = unwrap(castVote(swiping(), 'p1', 'a', true));
    expect(result.newMatch).toBe(false);
    expect(result.room.votes).toEqual({ a: { p1: true } });
    expect(result.room.matches).toEqual([]);
  });

  it('reports a match when every player likes the card', () => {
    const room = vote(swiping(), 'p1', 'a', true);
    const result = unwrap(castVote(room, 'p2', 'a', true));
    expect(result.newMatch).toBe(true);
    expect(result.room.matches).toEqual(['a']);
  });

  it('does not match when someone says nope', () => {
    const room = vote(swiping(), 'p1', 'a', true);
    const result = unwrap(castVote(room, 'p2', 'a', false));
    expect(result.newMatch).toBe(false);
    expect(result.room.matches).toEqual([]);
  });

  it('keeps matches in the order they happened', () => {
    let room = swiping();
    room = vote(room, 'p1', 'c', true);
    room = vote(room, 'p2', 'c', true);
    room = vote(room, 'p1', 'a', true);
    room = vote(room, 'p2', 'a', true);
    expect(room.matches).toEqual(['c', 'a']);
  });

  it('does not mutate the original room', () => {
    const room = swiping();
    castVote(room, 'p1', 'a', true);
    expect(room.votes).toEqual({});
  });

  it('marks the room done when everyone has voted on every card', () => {
    let room = swiping();
    for (const id of ['a', 'b', 'c']) {
      room = vote(room, 'p1', id, true);
      expect(room.status).toBe('swiping');
      room = vote(room, 'p2', id, id !== 'b');
    }
    expect(room.status).toBe('done');
    expect(room.matches).toEqual(['a', 'c']);
  });

  it('rejects a second vote on the same card', () => {
    const room = vote(swiping(), 'p1', 'a', true);
    expect(castVote(room, 'p1', 'a', false)).toEqual({ ok: false, error: 'ALREADY_VOTED' });
  });

  it('rejects unknown cards, unknown players and votes outside swiping', () => {
    expect(castVote(swiping(), 'p1', 'zzz', true)).toEqual({ ok: false, error: 'UNKNOWN_CARD' });
    expect(castVote(swiping(), 'nobody', 'a', true)).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
    expect(castVote(lobby(), 'p1', 'a', true)).toEqual({ ok: false, error: 'NOT_SWIPING' });
  });
});

describe('computeMatches / isFinished', () => {
  it('only counts cards liked by all current players, in deck order', () => {
    const room: Room = {
      ...swiping(),
      votes: { c: { p1: true, p2: true }, a: { p1: true, p2: true }, b: { p1: true } },
    };
    expect(computeMatches(room)).toEqual(['a', 'c']);
    expect(isFinished(room)).toBe(false);
  });

  it('recomputes for the remaining players when someone is gone', () => {
    const room: Room = { ...swiping(), votes: { a: { p1: true, p2: false } } };
    const withoutIvan: Room = { ...room, players: room.players.filter((p) => p.id !== 'p2') };
    expect(computeMatches(room)).toEqual([]);
    expect(computeMatches(withoutIvan)).toEqual(['a']);
  });
});

describe('computeAlmostMatches', () => {
  function fourPlayers(votes: Room['votes']): Room {
    const base = swiping();
    const extra = ['p3', 'p4'].map((id) => ({ id, name: id, isHost: false }));
    return {
      ...base,
      players: [...base.players, ...extra],
      cards: [card('a'), card('b'), card('c'), card('d')],
      votes,
    };
  }

  it('includes cards liked by at least half of the players, sorted by likes', () => {
    const room = fourPlayers({
      a: { p1: true, p2: true, p3: false, p4: false },
      b: { p1: true, p2: true, p3: true, p4: false },
      c: { p1: true, p2: false, p3: false, p4: false },
      d: { p1: true, p2: true, p3: true, p4: true },
    });
    expect(computeAlmostMatches(room)).toEqual([
      { cardId: 'b', likes: 3 },
      { cardId: 'a', likes: 2 },
    ]);
  });

  it('excludes full matches and keeps deck order for equal likes', () => {
    const room = fourPlayers({
      a: { p1: true, p2: true, p3: true, p4: true },
      b: { p1: false, p2: true, p3: true, p4: false },
      c: { p1: true, p2: false, p3: false, p4: true },
    });
    expect(computeAlmostMatches(room).map((m) => m.cardId)).toEqual(['b', 'c']);
  });

  it('treats exactly 50% as almost, but not less', () => {
    const room = fourPlayers({
      a: { p1: true, p2: true },
      b: { p1: true },
    });
    expect(computeAlmostMatches(room).map((m) => m.cardId)).toEqual(['a']);
  });

  it('counts only current players and ignores cards nobody liked', () => {
    const room: Room = {
      ...swiping(),
      votes: { a: { p1: true, p2: false, gone: true }, b: { p1: false, p2: false } },
    };
    expect(computeAlmostMatches(room)).toEqual([{ cardId: 'a', likes: 1 }]);
  });

  it('is empty when there are no votes or no players', () => {
    expect(computeAlmostMatches(swiping())).toEqual([]);
    expect(computeAlmostMatches({ ...swiping(), players: [] })).toEqual([]);
  });
});

describe('leaveRoom', () => {
  it('passes the host role to the next player when the host leaves', () => {
    const room = unwrap(joinRoom(lobby(), { id: 'p3', name: 'Maria' }));
    const after = unwrap(leaveRoom(room, 'p1')).room!;
    expect(after.players).toEqual([
      { id: 'p2', name: 'Ivan', isHost: true },
      { id: 'p3', name: 'Maria', isHost: false },
    ]);
  });

  it('keeps the host when someone else leaves', () => {
    const after = unwrap(leaveRoom(lobby(), 'p2')).room!;
    expect(after.players).toEqual([{ id: 'p1', name: 'Ana', isHost: true }]);
  });

  it('returns null when the last player leaves', () => {
    const solo = createRoom({ code: 'ABCD', deckId: 'movies', host: { id: 'p1', name: 'Ana' } });
    expect(unwrap(leaveRoom(solo, 'p1'))).toEqual({ room: null, newMatches: [] });
  });

  it('recomputes matches for the remaining players', () => {
    let room = swiping();
    room = vote(room, 'p1', 'a', true);
    room = vote(room, 'p2', 'a', false);
    room = vote(room, 'p1', 'b', true);
    const { room: after, newMatches } = unwrap(leaveRoom(room, 'p2'));
    expect(newMatches).toEqual(['a', 'b']);
    expect(after!.matches).toEqual(['a', 'b']);
    expect(after!.votes).toEqual({ a: { p1: true }, b: { p1: true } });
  });

  it('keeps existing matches first, in the order they happened', () => {
    let room = swiping();
    room = vote(room, 'p1', 'c', true);
    room = vote(room, 'p2', 'c', true);
    room = vote(room, 'p1', 'a', true);
    const { room: after, newMatches } = unwrap(leaveRoom(room, 'p2'));
    expect(newMatches).toEqual(['a']);
    expect(after!.matches).toEqual(['c', 'a']);
  });

  it('finishes the room when everyone left has voted on every card', () => {
    let room = swiping();
    for (const id of ['a', 'b', 'c']) room = vote(room, 'p1', id, false);
    expect(room.status).toBe('swiping');
    expect(unwrap(leaveRoom(room, 'p2')).room!.status).toBe('done');
  });

  it('does not finish a lobby', () => {
    expect(unwrap(leaveRoom(lobby(), 'p2')).room!.status).toBe('lobby');
  });

  it('rejects players who are not in the room', () => {
    expect(leaveRoom(lobby(), 'nobody')).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
  });
});

describe('next round', () => {
  /** Three players; a liked by all, b by two of three, c by one. */
  function finishedRound(): Room {
    let room = unwrap(joinRoom(lobby(), { id: 'p3', name: 'Maria' }));
    room = unwrap(startRoom(room, 'p1', CARDS));
    const likes: Record<string, string[]> = { a: ['p1', 'p2', 'p3'], b: ['p1', 'p2'], c: ['p3'] };
    for (const [cardId, likers] of Object.entries(likes)) {
      for (const p of ['p1', 'p2', 'p3']) room = vote(room, p, cardId, likers.includes(p));
    }
    expect(room.status).toBe('done');
    return room;
  }

  it('replays matches and almost matches only', () => {
    expect(nextRoundCards(finishedRound()).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('starts a fresh round with those cards', () => {
    const next = unwrap(startNextRound(finishedRound(), 'p1'));
    expect(next).toMatchObject({ status: 'swiping', votes: {}, matches: [], round: 2 });
    expect(next.cards.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('only lets the host start it, and only when the round is done', () => {
    expect(startNextRound(finishedRound(), 'p2')).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(startNextRound(swiping(), 'p1')).toEqual({ ok: false, error: 'ROUND_NOT_FINISHED' });
  });

  it('refuses when fewer than two cards are left', () => {
    let room = swiping();
    for (const id of ['a', 'b', 'c']) {
      room = vote(room, 'p1', id, id === 'a');
      room = vote(room, 'p2', id, id === 'a');
    }
    expect(startNextRound(room, 'p1')).toEqual({ ok: false, error: 'NOTHING_TO_NARROW' });
  });

  it('starts new rooms in round 1', () => {
    expect(lobby().round).toBe(1);
  });
});

describe('startPlaceFollowUp', () => {
  const bowling: Card = {
    ...card('bowl'),
    title: 'Bowling',
    emoji: '🎳',
    meta: { placeQuery: 'leisure=bowling_alley' },
  };

  /** Both players like bowling (a match) and nope everything else. */
  function doneWithBowling(): Room {
    let room = unwrap(startRoom(lobby(), 'p1', [bowling, card('a')]));
    for (const p of ['p1', 'p2']) {
      room = vote(room, p, 'bowl', true);
      room = vote(room, p, 'a', false);
    }
    return room;
  }

  it('turns the room into a places lobby for that kind of place', () => {
    const next = unwrap(startPlaceFollowUp(doneWithBowling(), 'p1', 'bowl'));
    expect(next).toMatchObject({
      deckId: 'places',
      status: 'lobby',
      cards: [],
      votes: {},
      matches: [],
      round: 1,
      options: { placeQuery: { tag: 'leisure=bowling_alley', label: 'Bowling', emoji: '🎳' } },
    });
    expect(next.players).toHaveLength(2);
  });

  it('keeps a location from an earlier places round', () => {
    const location = { lat: 42.7, lon: 23.3, radiusMeters: 1000 };
    const room = { ...doneWithBowling(), options: { location } };
    expect(unwrap(startPlaceFollowUp(room, 'p1', 'bowl')).options.location).toEqual(location);
  });

  it('needs a finished round, the host, and a matched card with a place query', () => {
    const room = doneWithBowling();
    expect(startPlaceFollowUp(room, 'p2', 'bowl')).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(startPlaceFollowUp(room, 'p1', 'a')).toEqual({ ok: false, error: 'NO_PLACE_FOR_CARD' });
    expect(startPlaceFollowUp(swiping(), 'p1', 'a')).toEqual({
      ok: false,
      error: 'ROUND_NOT_FINISHED',
    });
    const odd = { ...room, cards: [{ ...bowling, meta: { placeQuery: 'x"];out;' } }] };
    expect(startPlaceFollowUp(odd, 'p1', 'bowl')).toEqual({
      ok: false,
      error: 'NO_PLACE_FOR_CARD',
    });
  });
});

describe('combo night', () => {
  const DECKS = ['activities', 'food', 'movies'] as const;

  function comboLobby(): Room {
    const room = createRoom({
      code: 'ABCD',
      deckId: 'movies',
      host: { id: 'p1', name: 'Ana' },
      combo: DECKS,
    });
    return unwrap(joinRoom(room, { id: 'p2', name: 'Ivan' }));
  }

  /** Both players like `a`, nobody likes `b` or `c`. */
  function finishStep(room: Room): Room {
    let next = room;
    for (const p of ['p1', 'p2']) {
      for (const id of ['a', 'b', 'c']) next = vote(next, p, id, id === 'a');
    }
    expect(next.status).toBe('done');
    return next;
  }

  it('starts with the first combo deck', () => {
    const room = comboLobby();
    expect(room.deckId).toBe('activities');
    expect(room.combo).toEqual({ decks: [...DECKS], step: 0, picks: [] });
  });

  it('records the pick and names the next deck', () => {
    const done = finishStep(unwrap(startRoom(comboLobby(), 'p1', CARDS)));
    const { room, nextDeck } = unwrap(pickComboCard(done, 'p1', 'a'));
    expect(nextDeck).toBe('food');
    expect(room.combo).toMatchObject({
      step: 1,
      picks: [{ deckId: 'activities', card: CARDS[0] }],
    });
  });

  it('starts the next step with fresh cards and no carried-over filters', () => {
    const done = finishStep(unwrap(startRoom(comboLobby(), 'p1', CARDS)));
    const picked = {
      ...unwrap(pickComboCard(done, 'p1', 'a')).room,
      options: { tags: ['indoor'] },
    };
    const food = [card('pizza'), card('sushi')];
    const next = unwrap(startComboStep(picked, 'food', food));
    expect(next).toMatchObject({
      deckId: 'food',
      status: 'swiping',
      votes: {},
      matches: [],
      options: {},
    });
    expect(next.cards).toEqual(food);
    expect(next.players).toHaveLength(2);
  });

  it('completes the plan after the last deck', () => {
    let room = unwrap(startRoom(comboLobby(), 'p1', CARDS));
    for (const expected of ['food', 'movies', null]) {
      const { room: picked, nextDeck } = unwrap(pickComboCard(finishStep(room), 'p1', 'a'));
      expect(nextDeck).toBe(expected);
      room = nextDeck ? unwrap(startComboStep(picked, nextDeck, CARDS)) : picked;
    }
    expect(room.combo!.picks.map((p) => p.deckId)).toEqual([...DECKS]);
    expect(pickComboCard(room, 'p1', 'a')).toEqual({ ok: false, error: 'NOT_A_COMBO' });
  });

  it('only accepts a matched or almost matched card, from the host, once the step is done', () => {
    const swipingCombo = unwrap(startRoom(comboLobby(), 'p1', CARDS));
    const done = finishStep(swipingCombo);
    expect(pickComboCard(done, 'p1', 'b')).toEqual({ ok: false, error: 'UNKNOWN_CARD' });
    expect(pickComboCard(done, 'p2', 'a')).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(pickComboCard(swipingCombo, 'p1', 'a')).toEqual({
      ok: false,
      error: 'ROUND_NOT_FINISHED',
    });
    expect(pickComboCard(finishStep(swiping()), 'p1', 'a')).toEqual({
      ok: false,
      error: 'NOT_A_COMBO',
    });
  });
});

describe('toPublicRoom', () => {
  it("hides other players' votes and exposes only the viewer's", () => {
    let room = swiping();
    room = vote(room, 'p1', 'a', true);
    room = vote(room, 'p2', 'a', false);
    room = vote(room, 'p2', 'b', true);

    const view = toPublicRoom(room, 'p1');
    expect(view.selfId).toBe('p1');
    expect(view.myVotes).toEqual({ a: true });
    expect(view).not.toHaveProperty('votes');
    expect(JSON.stringify(view)).not.toContain('p2":');
  });

  it('reveals almost matches only once the room is done', () => {
    let room = swiping();
    room = vote(room, 'p1', 'a', true);
    room = vote(room, 'p2', 'a', false);
    expect(toPublicRoom(room, 'p1').almostMatches).toEqual([]);

    for (const id of ['b', 'c']) {
      room = vote(room, 'p1', id, false);
      room = vote(room, 'p2', id, false);
    }
    expect(room.status).toBe('done');
    expect(toPublicRoom(room, 'p2').almostMatches).toEqual([{ cardId: 'a', likes: 1 }]);
  });
});

describe('computeProgress', () => {
  it('counts voted cards per player, in players order', () => {
    let room = swiping();
    room = vote(room, 'p1', 'a', true);
    room = vote(room, 'p1', 'b', false);
    room = vote(room, 'p2', 'a', false);
    expect(computeProgress(room)).toEqual([
      { playerId: 'p1', voted: 2 },
      { playerId: 'p2', voted: 1 },
    ]);
  });

  it('has one entry per player for three players, all 0 in the lobby', () => {
    const room = unwrap(joinRoom(lobby(), { id: 'p3', name: 'Mia' }));
    expect(computeProgress(room).map((p) => p.playerId)).toEqual(['p1', 'p2', 'p3']);
    expect(computeProgress(room).every((p) => p.voted === 0)).toBe(true);
  });

  it('ignores votes on cards that are not in the deck', () => {
    const room: Room = { ...swiping(), votes: { zzz: { p1: true } } };
    expect(computeProgress(room)).toEqual([
      { playerId: 'p1', voted: 0 },
      { playerId: 'p2', voted: 0 },
    ]);
  });

  it('resets to 0 when the room starts', () => {
    const started = unwrap(startRoom(lobby(), 'p1', CARDS));
    expect(computeProgress(started).every((p) => p.voted === 0)).toBe(true);
  });

  it('does not reveal how a player voted', () => {
    const liked = vote(swiping(), 'p2', 'a', true);
    const noped = vote(swiping(), 'p2', 'a', false);
    expect(toPublicRoom(liked, 'p1').progress).toEqual(toPublicRoom(noped, 'p1').progress);
    expect(toPublicRoom(liked, 'p1').progress).toEqual([
      { playerId: 'p1', voted: 0 },
      { playerId: 'p2', voted: 1 },
    ]);
    expect(toPublicRoom(liked, 'p1').myVotes).toEqual({});
  });
});
