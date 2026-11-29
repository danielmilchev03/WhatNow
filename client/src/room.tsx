import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DeckId, ErrorCode, GeoLocation, PublicRoom } from '@whatnow/shared';
import { clearMatchIf } from './match';
import { clearSession, loadSession, saveSession } from './session';
import { socket } from './socket';

interface RoomContextValue {
  room: PublicRoom | null;
  error: ErrorCode | null;
  /** Counts every error event, so a repeated identical code is still observable as a change. */
  errorSeq: number;
  /** Card id of the most recent match, until dismissed. */
  lastMatch: string | null;
  createRoom: (deckId: DeckId, name: string, combo?: boolean) => void;
  joinRoom: (code: string, name: string) => void;
  /** Host only: sets the lobby tag filter. */
  setTags: (tags: string[]) => void;
  /** Host only: where to look for places. */
  setLocation: (location: GeoLocation) => void;
  /** Host only: add or remove one custom deck card. */
  addCustomCard: (title: string) => void;
  removeCustomCard: (title: string) => void;
  startRoom: () => void;
  vote: (cardId: string, like: boolean) => void;
  dismissError: () => void;
  /** Dismisses the overlay for `cardId` only; a newer match stays up. */
  dismissMatch: (cardId: string) => void;
  leaveRoom: () => void;
  /** Host only, once the round is done. */
  nextRound: () => void;
  /** Host only, once the round is done: a places round for a matched card. */
  findPlace: (cardId: string) => void;
  /** Host only, combo night: keep this card and move to the next deck. */
  comboPick: (cardId: string) => void;
}

const RoomContext = createContext<RoomContextValue | null>(null);

/** Holds the room state pushed by the server. The server is the source of truth; this only mirrors it. */
export function RoomProvider({ children }: { children: ReactNode }) {
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [lastMatch, setLastMatch] = useState<string | null>(null);

  useEffect(() => {
    const onState = (next: PublicRoom) => {
      setRoom(next);
      setError(null);
      saveSession({ code: next.code, playerId: next.selfId });
    };
    const onMatch = ({ cardId }: { cardId: string }) => setLastMatch(cardId);
    const onError = ({ code }: { code: ErrorCode }) => {
      if (code === 'SESSION_EXPIRED') {
        clearSession();
        setRoom(null);
      }
      setError(code);
      setErrorSeq((n) => n + 1);
    };

    // On every (re)connection, rejoin the room this tab was in, if any.
    const onConnect = () => {
      const session = loadSession();
      if (session) socket.emit('room:rejoin', session);
    };

    socket.on('connect', onConnect);
    if (socket.connected) onConnect();
    socket.on('room:state', onState);
    socket.on('match', onMatch);
    socket.on('error', onError);
    return () => {
      socket.off('connect', onConnect);
      socket.off('room:state', onState);
      socket.off('match', onMatch);
      socket.off('error', onError);
    };
  }, []);

  const value = useMemo<RoomContextValue>(
    () => ({
      room,
      error,
      errorSeq,
      lastMatch,
      createRoom: (deckId, name, combo) =>
        socket.emit('room:create', { deckId, name, ...(combo ? { combo } : {}) }),
      joinRoom: (code, name) => socket.emit('room:join', { code, name }),
      setTags: (tags) => socket.emit('room:options', { tags }),
      setLocation: (location) => socket.emit('room:options', { location }),
      addCustomCard: (title) => socket.emit('room:options', { addCustomCard: title }),
      removeCustomCard: (title) => socket.emit('room:options', { removeCustomCard: title }),
      startRoom: () => socket.emit('room:start'),
      vote: (cardId, like) => socket.emit('card:vote', { cardId, like }),
      nextRound: () => socket.emit('room:nextRound'),
      findPlace: (cardId) => socket.emit('room:findPlace', { cardId }),
      comboPick: (cardId) => socket.emit('room:comboPick', { cardId }),
      dismissError: () => setError(null),
      dismissMatch: (cardId) => setLastMatch((current) => clearMatchIf(current, cardId)),
      leaveRoom: () => {
        socket.emit('room:leave');
        clearSession();
        setRoom(null);
        setLastMatch(null);
      },
    }),
    [room, error, errorSeq, lastMatch],
  );

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): RoomContextValue {
  const ctx = useContext(RoomContext);
  if (!ctx) throw new Error('useRoom must be used inside <RoomProvider>');
  return ctx;
}
