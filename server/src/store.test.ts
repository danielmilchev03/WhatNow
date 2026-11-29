import { describe, expect, it } from 'vitest';
import { createRoom } from './rooms';
import { RoomStore } from './store';

const HOUR = 60 * 60 * 1000;
const room = (code: string) =>
  createRoom({ code, deckId: 'movies', host: { id: 'p1', name: 'Ana' } });

describe('RoomStore.removeIdle', () => {
  it('removes rooms idle for at least the limit and keeps the rest', () => {
    let now = 0;
    const store = new RoomStore(() => now);
    store.set(room('OLDD'));
    now = HOUR;
    store.set(room('NEWW'));
    now = 2 * HOUR;

    expect(store.removeIdle(2 * HOUR)).toEqual(['OLDD']);
    expect(store.has('OLDD')).toBe(false);
    expect(store.has('NEWW')).toBe(true);
  });

  it('counts every update as activity', () => {
    let now = 0;
    const store = new RoomStore(() => now);
    store.set(room('ABCD'));
    now = 1.5 * HOUR;
    store.set(room('ABCD'));
    now = 3 * HOUR;
    expect(store.removeIdle(2 * HOUR)).toEqual([]);
    now = 3.5 * HOUR;
    expect(store.removeIdle(2 * HOUR)).toEqual(['ABCD']);
  });
});
