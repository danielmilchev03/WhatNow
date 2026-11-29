import type { Room } from '@whatnow/shared';

export type Clock = () => number;

/**
 * In-memory room storage. No database: rooms live as long as the server process.
 * Every `set` counts as activity, so idle rooms can be swept.
 */
export class RoomStore {
  private readonly rooms = new Map<string, { room: Room; lastActivity: number }>();

  constructor(private readonly now: Clock = Date.now) {}

  get(code: string): Room | undefined {
    return this.rooms.get(code)?.room;
  }

  has(code: string): boolean {
    return this.rooms.has(code);
  }

  set(room: Room): void {
    this.rooms.set(room.code, { room, lastActivity: this.now() });
  }

  delete(code: string): void {
    this.rooms.delete(code);
  }

  /** Removes rooms with no activity for `maxIdleMs` and returns their codes. */
  removeIdle(maxIdleMs: number): string[] {
    const cutoff = this.now() - maxIdleMs;
    const removed: string[] = [];
    for (const [code, entry] of this.rooms) {
      if (entry.lastActivity <= cutoff) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    return removed;
  }

  get size(): number {
    return this.rooms.size;
  }
}
