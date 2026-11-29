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

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// A separate server with very short timings, so the other socket tests aren't affected.
const { httpServer, io } = createAppServer({ idleRoomMs: 100, sweepIntervalMs: 25 });
let url: string;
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

describe('idle room cleanup', () => {
  it('closes idle rooms and tells the players', async () => {
    const host = client();
    const created = new Promise<PublicRoom>((resolve) => host.once('room:state', resolve));
    host.emit('room:create', { deckId: 'movies', name: 'Ana' });
    const { code } = await created;

    const expired = await new Promise<ErrorPayload>((resolve) => host.once('error', resolve));
    expect(expired.code).toBe('SESSION_EXPIRED');

    const other = client();
    const notFound = new Promise<ErrorPayload>((resolve) => other.once('error', resolve));
    other.emit('room:join', { code, name: 'Ivan' });
    expect((await notFound).code).toBe('ROOM_NOT_FOUND');
  });
});
