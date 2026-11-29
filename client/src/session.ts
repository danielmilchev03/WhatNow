import type { RejoinPayload } from '@whatnow/shared';

const KEY = 'whatnow:session';

/**
 * The room this tab is playing in, so a reload can rejoin as the same player.
 * Kept in sessionStorage: it survives reloads but isn't shared between tabs, so two tabs
 * in the same browser stay two different players.
 */
export function loadSession(
  storage: Storage | undefined = safeSessionStorage(),
): RejoinPayload | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as RejoinPayload).code === 'string' &&
      typeof (value as RejoinPayload).playerId === 'string'
    ) {
      const { code, playerId } = value as RejoinPayload;
      return { code, playerId };
    }
  } catch {
    // Corrupt value or storage unavailable: start fresh.
  }
  return null;
}

export function saveSession(
  session: RejoinPayload,
  storage: Storage | undefined = safeSessionStorage(),
): void {
  try {
    storage?.setItem(KEY, JSON.stringify(session));
  } catch {
    // Storage full or blocked: reconnect just won't work.
  }
}

export function clearSession(storage: Storage | undefined = safeSessionStorage()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

function safeSessionStorage(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}
