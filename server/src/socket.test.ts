import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ErrorPayload,
  PublicRoom,
  ServerToClientEvents,
} from '@whatnow/shared';
import { createAppServer } from './app';
import { createDefaultRegistry } from './providers';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let url: string;
const GRACE_MS = 150;
// External APIs are faked: no test may reach the network (the places deck prefetches).
const offlineFetch = async () => Response.json({ elements: [] });
const { httpServer, io } = createAppServer({
  disconnectGraceMs: GRACE_MS,
  registry: createDefaultRegistry({ fetch: offlineFetch }),
});
const clients: ClientSocket[] = [];

beforeAll(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of clients) c.disconnect();
  await io.close();
});

function client(): ClientSocket {
  const socket: ClientSocket = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(socket);
  return socket;
}

/** Resolves with the next room:state that satisfies the predicate. */
function nextState(socket: ClientSocket, predicate: (room: PublicRoom) => boolean = () => true) {
  return new Promise<PublicRoom>((resolve) => {
    const listener = (room: PublicRoom) => {
      if (!predicate(room)) return;
      socket.off('room:state', listener);
      resolve(room);
    };
    socket.on('room:state', listener);
  });
}

const nextError = (socket: ClientSocket) =>
  new Promise<ErrorPayload>((resolve) => socket.once('error', resolve));

describe('socket flow', () => {
  it('two players create, join, start, both like a card and both get the match', async () => {
    const host = client();
    const guest = client();

    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;
    expect(code).toMatch(/^[A-Z]{4}$/);

    const hostSeesGuest = nextState(host, (r) => r.players.length === 2);
    const guestJoined = nextState(guest);
    guest.emit('room:join', { code: code.toLowerCase(), name: 'Ivan' });
    const guestView = await guestJoined;
    await hostSeesGuest;
    expect(guestView.players.map((p) => p.name)).toEqual(['Ana', 'Ivan']);

    const hostSwiping = nextState(host, (r) => r.status === 'swiping');
    const guestSwiping = nextState(guest, (r) => r.status === 'swiping');
    host.emit('room:start');
    const [hostRoom, guestRoom] = await Promise.all([hostSwiping, guestSwiping]);
    expect(hostRoom.cards.length).toBeGreaterThan(0);
    expect(guestRoom.cards.map((c) => c.id)).toEqual(hostRoom.cards.map((c) => c.id));

    const cardId = hostRoom.cards[0]!.id;
    const hostMatch = new Promise((resolve) => host.once('match', resolve));
    const guestMatch = new Promise((resolve) => guest.once('match', resolve));
    host.emit('card:vote', { cardId, like: true });
    guest.emit('card:vote', { cardId, like: true });

    expect(await hostMatch).toEqual({ cardId });
    expect(await guestMatch).toEqual({ cardId });
  });

  it("does not leak other players' votes", async () => {
    const host = client();
    const guest = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'activities', name: 'Ana' });
    const { code } = await created;

    const joined = nextState(host, (r) => r.players.length === 2);
    guest.emit('room:join', { code, name: 'Ivan' });
    await joined;

    const swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    const room = await swiping;

    const hostSeesVote = nextState(host);
    guest.emit('card:vote', { cardId: room.cards[0]!.id, like: true });
    const view = await hostSeesVote;
    expect(view.myVotes).toEqual({});
    expect(view).not.toHaveProperty('votes');
  });

  it("sends everyone's progress counts after a vote", async () => {
    const host = client();
    const guest = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'activities', name: 'Ana' });
    const { code } = await created;

    const joined = nextState(host, (r) => r.players.length === 2);
    guest.emit('room:join', { code, name: 'Ivan' });
    await joined;

    const swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    const room = await swiping;

    const hostView = nextState(host, (r) => r.progress.some((p) => p.voted === 1));
    const guestView = nextState(guest, (r) => r.progress.some((p) => p.voted === 1));
    host.emit('card:vote', { cardId: room.cards[0]!.id, like: true });
    for (const view of await Promise.all([hostView, guestView])) {
      expect(view.progress.map((p) => p.voted)).toEqual([1, 0]);
    }
  });

  it('sends error codes for bad input', async () => {
    const socket = client();

    const invalid = nextError(socket);
    socket.emit('room:create', { deckId: 'nope', name: '' } as never);
    expect((await invalid).code).toBe('INVALID_PAYLOAD');

    const notFound = nextError(socket);
    socket.emit('room:join', { code: 'QQQQ', name: 'Ana' });
    expect((await notFound).code).toBe('ROOM_NOT_FOUND');

    const created = nextState(socket);
    socket.emit('room:create', { deckId: 'places', name: 'Ana' });
    await created;
    const noLocation = nextError(socket);
    socket.emit('room:start');
    expect((await noLocation).code).toBe('LOCATION_REQUIRED');
  });

  it('lets the host set and clear a location for the places deck', async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'places', name: 'Ana' });
    await created;

    const location = { lat: 42.6977, lon: 23.3219, radiusMeters: 1000, label: 'Sofia' };
    const withLocation = nextState(host, (r) => r.options.location !== undefined);
    host.emit('room:options', { location });
    expect((await withLocation).options.location).toEqual(location);

    const cleared = nextState(host, (r) => r.options.location === undefined);
    host.emit('room:options', { location: null });
    await cleared;

    const invalid = nextError(host);
    host.emit('room:options', { location: { lat: 500, lon: 0, radiusMeters: 1000 } });
    expect((await invalid).code).toBe('INVALID_PAYLOAD');
  });

  it('only lets the host start', async () => {
    const host = client();
    const guest = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;

    const joined = nextState(guest);
    guest.emit('room:join', { code, name: 'Ivan' });
    await joined;

    const error = nextError(guest);
    guest.emit('room:start');
    expect((await error).code).toBe('NOT_HOST');
  });

  it("deals only cards matching the host's tag filter", async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    await created;

    const filtered = nextState(host, (r) => r.options.tags?.length === 1);
    host.emit('room:options', { tags: ['horror'] });
    expect((await filtered).options.tags).toEqual(['horror']);

    const swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    const room = await swiping;
    expect(room.cards.length).toBeGreaterThan(0);
    for (const card of room.cards) expect(card.tags).toContain('horror');
  });

  it('reports NO_CARDS when the filter matches nothing', async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    await created;

    const filtered = nextState(host, (r) => r.options.tags !== undefined);
    host.emit('room:options', { tags: ['no-such-tag'] });
    await filtered;

    const error = nextError(host);
    host.emit('room:start');
    expect((await error).code).toBe('NO_CARDS');
  });
});

describe('leaving', () => {
  async function twoPlayerRoom() {
    const host = client();
    const guest = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;
    const joined = nextState(host, (r) => r.players.length === 2);
    guest.emit('room:join', { code, name: 'Ivan' });
    await joined;
    return { host, guest, code };
  }

  it('passes the host role on when the host leaves', async () => {
    const { host, guest } = await twoPlayerRoom();
    const promoted = nextState(guest, (r) => r.players.length === 1);
    host.emit('room:leave');
    const room = await promoted;
    expect(room.players).toEqual([expect.objectContaining({ name: 'Ivan', isHost: true })]);
  });

  it('treats a disconnect as leaving once the grace period is over', async () => {
    const { host, guest } = await twoPlayerRoom();
    const alone = nextState(host, (r) => r.players.length === 1);
    guest.disconnect();
    expect((await alone).players.map((p) => p.name)).toEqual(['Ana']);
  });

  it('turns cards into matches when the only nope leaves mid-swipe', async () => {
    const { host, guest } = await twoPlayerRoom();
    const swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    const cardId = (await swiping).cards[0]!.id;

    const hostVoted = nextState(host, (r) => r.myVotes[cardId] === true);
    host.emit('card:vote', { cardId, like: true });
    await hostVoted;
    const guestVoted = nextState(guest, (r) => r.myVotes[cardId] === false);
    guest.emit('card:vote', { cardId, like: false });
    await guestVoted;

    const match = new Promise((resolve) => host.once('match', resolve));
    guest.emit('room:leave');
    expect(await match).toEqual({ cardId });
  });

  it('deletes the room when the last player leaves', async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;
    host.emit('room:leave');

    const other = client();
    const error = nextError(other);
    other.emit('room:join', { code, name: 'Ivan' });
    expect((await error).code).toBe('ROOM_NOT_FOUND');
  });
});

describe('find a place for a match', () => {
  it('sends everyone to a places lobby for the matched activity', async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'activities', name: 'Ana' });
    await created;
    const swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    const room = await swiping;

    const done = nextState(host, (r) => r.status === 'done');
    for (const c of room.cards) host.emit('card:vote', { cardId: c.id, like: c.id === 'bowling' });
    await done;

    const placesLobby = nextState(host, (r) => r.deckId === 'places');
    host.emit('room:findPlace', { cardId: 'bowling' });
    const next = await placesLobby;
    expect(next.status).toBe('lobby');
    expect(next.options.placeQuery).toEqual({
      tag: 'leisure=bowling_alley',
      label: 'Bowling',
      emoji: '🎳',
    });

    const error = nextError(host);
    host.emit('room:start');
    expect((await error).code).toBe('LOCATION_REQUIRED');
  });
});

describe('combo night', () => {
  it('plays activities, food and movies in a row and ends with the plan', async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana', combo: true });
    expect((await created).deckId).toBe('activities');

    let swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    let room = await swiping;
    const picked: string[] = [];

    for (const nextDeck of ['food', 'movies', null]) {
      const done = nextState(host, (r) => r.status === 'done');
      for (const c of room.cards) host.emit('card:vote', { cardId: c.id, like: true });
      const finished = await done;
      const choice = finished.matches[0]!;
      picked.push(choice);

      if (nextDeck) {
        swiping = nextState(host, (r) => r.status === 'swiping' && r.deckId === nextDeck);
        host.emit('room:comboPick', { cardId: choice });
        room = await swiping;
      } else {
        const plan = nextState(host, (r) => r.combo?.picks.length === 3);
        host.emit('room:comboPick', { cardId: choice });
        room = await plan;
      }
    }

    expect(room.combo!.picks.map((p) => [p.deckId, p.card.id])).toEqual([
      ['activities', picked[0]],
      ['food', picked[1]],
      ['movies', picked[2]],
    ]);
  });
});

describe('custom deck', () => {
  it("deals exactly the host's cards", async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'custom', name: 'Ana' });
    await created;

    const empty = nextError(host);
    host.emit('room:start');
    expect((await empty).code).toBe('NO_CARDS');

    // Sent back to back, without waiting: none of them may get lost.
    const withCards = nextState(host, (r) => r.options.customCards?.length === 3);
    for (const title of ['Sushi', 'Pizza', 'Tacos']) {
      host.emit('room:options', { addCustomCard: title });
    }
    await withCards;

    const swiping = nextState(host, (r) => r.status === 'swiping');
    host.emit('room:start');
    const room = await swiping;
    expect(room.cards.map((c) => c.title).sort()).toEqual(['Pizza', 'Sushi', 'Tacos']);
  });
});

describe('reconnect', () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('lets a player rejoin after a reload and keeps their votes', async () => {
    const host = client();
    const guest = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;
    const joined = nextState(guest);
    guest.emit('room:join', { code, name: 'Ivan' });
    const { selfId: ivanId } = await joined;

    const swiping = nextState(guest, (r) => r.status === 'swiping');
    host.emit('room:start');
    const cardId = (await swiping).cards[0]!.id;
    const voted = nextState(guest, (r) => r.myVotes[cardId] !== undefined);
    guest.emit('card:vote', { cardId, like: true });
    await voted;

    guest.disconnect();
    const reloaded = client();
    const back = nextState(reloaded);
    reloaded.emit('room:rejoin', { code, playerId: ivanId });
    const room = await back;
    expect(room.selfId).toBe(ivanId);
    expect(room.status).toBe('swiping');
    expect(room.myVotes).toEqual({ [cardId]: true });

    // Still there after the old connection's grace period has passed.
    await sleep(GRACE_MS * 2);
    const stillTwo = nextState(host);
    reloaded.emit('card:vote', { cardId: room.cards[1]!.id, like: false });
    expect((await stillTwo).players.map((p) => p.name)).toEqual(['Ana', 'Ivan']);
  });

  it('ignores a repeated rejoin on the same connection', async () => {
    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code, selfId } = await created;

    const first = nextState(host);
    host.emit('room:rejoin', { code, playerId: selfId });
    await first;
    const second = nextState(host);
    host.emit('room:rejoin', { code, playerId: selfId });
    expect((await second).players.map((p) => p.name)).toEqual(['Ana']);
  });

  it('reports SESSION_EXPIRED for an unknown room or player', async () => {
    const socket = client();
    const noRoom = nextError(socket);
    socket.emit('room:rejoin', { code: 'QQQQ', playerId: crypto.randomUUID() });
    expect((await noRoom).code).toBe('SESSION_EXPIRED');

    const host = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;
    const noPlayer = nextError(socket);
    socket.emit('room:rejoin', { code, playerId: crypto.randomUUID() });
    expect((await noPlayer).code).toBe('SESSION_EXPIRED');
  });

  it('removes a player who does not come back in time', async () => {
    const host = client();
    const guest = client();
    const created = nextState(host);
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;
    const joined = nextState(guest);
    guest.emit('room:join', { code, name: 'Ivan' });
    const { selfId } = await joined;

    guest.disconnect();
    await sleep(GRACE_MS * 2);
    const late = client();
    const error = nextError(late);
    late.emit('room:rejoin', { code, playerId: selfId });
    expect((await error).code).toBe('SESSION_EXPIRED');
  });
});

describe('GET /api/decks/:deckId/tags', () => {
  it('lists the tags of an available deck', async () => {
    const res = await fetch(`${url}/api/decks/movies/tags`);
    expect(res.status).toBe(200);
    const tags = (await res.json()) as string[];
    expect(tags).toContain('drama');
    expect([...tags].sort()).toEqual(tags);
  });

  it('returns 404 for unknown decks', async () => {
    expect((await fetch(`${url}/api/decks/nope/tags`)).status).toBe(404);
  });

  it('lists place categories without any network call', async () => {
    const res = await fetch(`${url}/api/decks/places/tags`);
    expect(await res.json()).toEqual(['restaurant', 'cafe', 'bar', 'cinema', 'park']);
  });
});

describe('GET /api/geocode', () => {
  it('rejects missing or too short queries', async () => {
    expect((await fetch(`${url}/api/geocode`)).status).toBe(400);
    expect((await fetch(`${url}/api/geocode?q=a`)).status).toBe(400);
  });
});
