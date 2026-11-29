import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type { ZodType } from 'zod';
import {
  COMBO_DECKS,
  LOCATION_DECKS,
  type ClientToServerEvents,
  type ErrorCode,
  type ServerToClientEvents,
} from '@whatnow/shared';
import type { ProviderRegistry } from './providers';
import {
  castVote,
  editCustomCards,
  createRoom,
  generateRoomCode,
  joinRoom,
  leaveRoom,
  normalizeRoomCode,
  pickComboCard,
  setRoomLocation,
  setRoomTags,
  shuffle,
  startComboStep,
  startNextRound,
  startPlaceFollowUp,
  startRoom,
  toPublicRoom,
} from './rooms';
import {
  comboPickSchema,
  createRoomSchema,
  findPlaceSchema,
  joinRoomSchema,
  rejoinSchema,
  roomOptionsSchema,
  voteSchema,
} from './schemas';
import type { RoomStore } from './store';

interface SocketData {
  playerId?: string;
  roomCode?: string;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type InterServerEvents = {};

export type TypedServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export interface SocketDeps {
  registry: ProviderRegistry;
  store: RoomStore;
  /** How long a disconnected player keeps their seat before being removed. Default 60 s. */
  disconnectGraceMs?: number;
  /** Rooms with no activity for this long are removed. Default 2 h. */
  idleRoomMs?: number;
  /** How often to look for idle rooms. Default 5 min. */
  sweepIntervalMs?: number;
}

const DEFAULT_DISCONNECT_GRACE_MS = 60_000;
const DEFAULT_IDLE_ROOM_MS = 2 * 60 * 60 * 1000;
const DEFAULT_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/** Thin glue between Socket.IO and the pure room logic in rooms.ts. */
export function attachSocketHandlers(
  io: TypedServer,
  {
    registry,
    store,
    disconnectGraceMs = DEFAULT_DISCONNECT_GRACE_MS,
    idleRoomMs = DEFAULT_IDLE_ROOM_MS,
    sweepIntervalMs = DEFAULT_SWEEP_INTERVAL_MS,
  }: SocketDeps,
): void {
  /** Pending removals of disconnected players, by player id. */
  const removalTimers = new Map<string, NodeJS.Timeout>();

  const sendError = (socket: TypedSocket, code: ErrorCode, message: string = code) => {
    socket.emit('error', { code, message });
  };

  /** Sends every socket in the room its own view of the room. */
  const broadcastRoom = (code: string) => {
    const room = store.get(code);
    if (!room) return;
    for (const socketId of io.sockets.adapter.rooms.get(code) ?? []) {
      const playerId = io.sockets.sockets.get(socketId)?.data.playerId;
      if (playerId) io.to(socketId).emit('room:state', toPublicRoom(room, playerId));
    }
  };

  /** True if some socket is currently attached to this player in this room. */
  const isConnected = (code: string, playerId: string) =>
    [...(io.sockets.adapter.rooms.get(code) ?? [])].some(
      (id) => io.sockets.sockets.get(id)?.data.playerId === playerId,
    );

  /** Removes a player from a room and tells everyone else. */
  const removeFromRoom = (roomCode: string, playerId: string) => {
    const room = store.get(roomCode);
    if (!room) return;
    const result = leaveRoom(room, playerId);
    if (!result.ok) return;
    if (!result.value.room) {
      store.delete(roomCode);
      return;
    }
    store.set(result.value.room);
    broadcastRoom(roomCode);
    for (const cardId of result.value.newMatches) io.to(roomCode).emit('match', { cardId });
  };

  /** Takes the socket's player out of its room right away (they chose to leave). */
  const removePlayer = (socket: TypedSocket) => {
    const { roomCode, playerId } = socket.data;
    socket.data = {};
    if (!roomCode || !playerId) return;
    void socket.leave(roomCode);
    removeFromRoom(roomCode, playerId);
  };

  /**
   * A dropped connection keeps the seat for a while, so a reload or a flaky phone connection
   * can rejoin. When the timer fires the player is removed, unless they're connected again.
   */
  const scheduleRemoval = (roomCode: string, playerId: string) => {
    clearTimeout(removalTimers.get(playerId));
    const timer = setTimeout(() => {
      removalTimers.delete(playerId);
      if (!isConnected(roomCode, playerId)) removeFromRoom(roomCode, playerId);
    }, disconnectGraceMs);
    timer.unref();
    removalTimers.set(playerId, timer);
  };

  const enterRoom = (socket: TypedSocket, code: string, playerId: string) => {
    const { roomCode, playerId: currentId } = socket.data;
    if (roomCode === code && currentId === playerId) return;
    removePlayer(socket);
    clearTimeout(removalTimers.get(playerId));
    removalTimers.delete(playerId);
    socket.data = { playerId, roomCode: code };
    void socket.join(code);
  };

  /** Removes idle rooms; anyone still attached is sent back to the home screen. */
  const sweep = setInterval(() => {
    for (const code of store.removeIdle(idleRoomMs)) {
      io.to(code).emit('error', {
        code: 'SESSION_EXPIRED',
        message: 'Room closed after inactivity',
      });
      io.in(code).socketsLeave(code);
    }
  }, sweepIntervalMs);
  sweep.unref();

  io.on('connection', (socket) => {
    /** Validates the payload and reports errors, so handlers only see valid input. */
    const on = <T>(
      event: keyof ClientToServerEvents,
      schema: ZodType<T> | null,
      handler: (payload: T) => Promise<void> | void,
    ) => {
      const listener = async (raw: unknown) => {
        let payload: T;
        if (schema) {
          const parsed = schema.safeParse(raw);
          if (!parsed.success) return sendError(socket, 'INVALID_PAYLOAD', parsed.error.message);
          payload = parsed.data;
        } else {
          payload = undefined as T;
        }
        try {
          await handler(payload);
        } catch (err) {
          console.error(`[socket] ${event} failed`, err);
          sendError(socket, 'INTERNAL', 'Something went wrong');
        }
      };
      // Payloads are validated above, so the listener takes `unknown` instead of the typed payload.
      socket.on(event, listener as ClientToServerEvents[typeof event]);
    };

    /** The room this socket is in, or undefined after sending NOT_IN_ROOM. */
    const currentRoom = () => {
      const { roomCode, playerId } = socket.data;
      const room = roomCode ? store.get(roomCode) : undefined;
      if (!room || !playerId) {
        sendError(socket, 'NOT_IN_ROOM');
        return undefined;
      }
      return { room, playerId };
    };

    on('room:create', createRoomSchema, ({ deckId, name, options, combo }) => {
      const decks = combo ? COMBO_DECKS : [deckId];
      if (decks.some((d) => !registry.get(d))) return sendError(socket, 'DECK_UNAVAILABLE');
      const code = generateRoomCode((c) => store.has(c));
      const playerId = randomUUID();
      store.set(
        createRoom({
          code,
          deckId,
          options,
          host: { id: playerId, name },
          ...(combo ? { combo: COMBO_DECKS } : {}),
        }),
      );
      enterRoom(socket, code, playerId);
      broadcastRoom(code);
    });

    on('room:join', joinRoomSchema, ({ code: rawCode, name }) => {
      const code = normalizeRoomCode(rawCode);
      const room = store.get(code);
      if (!room) return sendError(socket, 'ROOM_NOT_FOUND');
      const playerId = randomUUID();
      const result = joinRoom(room, { id: playerId, name });
      if (!result.ok) return sendError(socket, result.error);
      store.set(result.value);
      enterRoom(socket, code, playerId);
      broadcastRoom(code);
    });

    on('room:rejoin', rejoinSchema, ({ code: rawCode, playerId }) => {
      const code = normalizeRoomCode(rawCode);
      const room = store.get(code);
      if (!room?.players.some((p) => p.id === playerId))
        return sendError(socket, 'SESSION_EXPIRED');
      enterRoom(socket, code, playerId);
      broadcastRoom(code);
    });

    on('room:options', roomOptionsSchema, ({ tags, location, addCustomCard, removeCustomCard }) => {
      const ctx = currentRoom();
      if (!ctx) return;
      let room = ctx.room;
      if (tags !== undefined) {
        const result = setRoomTags(room, ctx.playerId, tags);
        if (!result.ok) return sendError(socket, result.error);
        room = result.value;
      }
      if (location !== undefined) {
        const result = setRoomLocation(room, ctx.playerId, location);
        if (!result.ok) return sendError(socket, result.error);
        room = result.value;
        // Warm the cache while the host invites people: some sources (Overpass) are slow.
        if (location) registry.getCards(room.deckId, room.options).catch(() => undefined);
      }
      if (addCustomCard !== undefined || removeCustomCard !== undefined) {
        const result = editCustomCards(room, ctx.playerId, {
          add: addCustomCard,
          remove: removeCustomCard,
        });
        if (!result.ok) return sendError(socket, result.error);
        room = result.value;
      }
      store.set(room);
      broadcastRoom(room.code);
    });

    on('room:start', null, async () => {
      const ctx = currentRoom();
      if (!ctx) return;
      const { deckId, options } = ctx.room;
      if (!registry.get(deckId)) return sendError(socket, 'DECK_UNAVAILABLE');
      if (LOCATION_DECKS.includes(deckId) && !options.location) {
        return sendError(socket, 'LOCATION_REQUIRED');
      }
      let cards;
      try {
        cards = await registry.getCards(deckId, options);
      } catch (err) {
        console.error(`[socket] loading ${deckId} cards failed`, err);
        return sendError(socket, 'PROVIDER_FAILED');
      }
      // Places stay nearest-first; every other deck is shuffled.
      if (!LOCATION_DECKS.includes(deckId)) cards = shuffle(cards);

      // Re-read after the await: the room may have changed while cards were loading.
      const room = store.get(ctx.room.code);
      if (!room) return sendError(socket, 'ROOM_NOT_FOUND');
      const result = startRoom(room, ctx.playerId, cards);
      if (!result.ok) return sendError(socket, result.error);
      store.set(result.value);
      broadcastRoom(room.code);
    });

    on('room:leave', null, () => removePlayer(socket));

    on('room:comboPick', comboPickSchema, async ({ cardId }) => {
      const ctx = currentRoom();
      if (!ctx) return;
      const picked = pickComboCard(ctx.room, ctx.playerId, cardId);
      if (!picked.ok) return sendError(socket, picked.error);
      const { room, nextDeck } = picked.value;
      store.set(room);
      if (!nextDeck) return broadcastRoom(room.code);

      let cards;
      try {
        cards = shuffle(await registry.getCards(nextDeck, {}));
      } catch (err) {
        console.error(`[socket] loading ${nextDeck} cards failed`, err);
        return sendError(socket, 'PROVIDER_FAILED');
      }
      // Re-read after the await, so votes or leaves in the meantime aren't lost.
      const latest = store.get(room.code);
      if (!latest) return sendError(socket, 'ROOM_NOT_FOUND');
      const started = startComboStep(latest, nextDeck, cards);
      if (!started.ok) return sendError(socket, started.error);
      store.set(started.value);
      broadcastRoom(room.code);
    });

    on('room:findPlace', findPlaceSchema, ({ cardId }) => {
      const ctx = currentRoom();
      if (!ctx) return;
      const result = startPlaceFollowUp(ctx.room, ctx.playerId, cardId);
      if (!result.ok) return sendError(socket, result.error);
      store.set(result.value);
      broadcastRoom(ctx.room.code);
      const { location } = result.value.options;
      if (location) registry.getCards('places', result.value.options).catch(() => undefined);
    });

    on('room:nextRound', null, () => {
      const ctx = currentRoom();
      if (!ctx) return;
      const result = startNextRound(ctx.room, ctx.playerId);
      if (!result.ok) return sendError(socket, result.error);
      store.set(result.value);
      broadcastRoom(ctx.room.code);
    });

    socket.on('disconnect', () => {
      const { roomCode, playerId } = socket.data;
      if (roomCode && playerId) scheduleRemoval(roomCode, playerId);
    });

    on('card:vote', voteSchema, ({ cardId, like }) => {
      const ctx = currentRoom();
      if (!ctx) return;
      const result = castVote(ctx.room, ctx.playerId, cardId, like);
      if (!result.ok) return sendError(socket, result.error);
      store.set(result.value.room);
      broadcastRoom(ctx.room.code);
      if (result.value.newMatch) io.to(ctx.room.code).emit('match', { cardId });
    });
  });
}
