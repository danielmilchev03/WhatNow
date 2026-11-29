import { describe, expect, it } from 'vitest';
import { clearSession, loadSession, saveSession } from './session';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('session', () => {
  it('round-trips the room code and player id', () => {
    const storage = memoryStorage();
    saveSession({ code: 'KTVZ', playerId: 'abc' }, storage);
    expect(loadSession(storage)).toEqual({ code: 'KTVZ', playerId: 'abc' });
  });

  it('returns null when nothing is saved or after clearing', () => {
    const storage = memoryStorage();
    expect(loadSession(storage)).toBeNull();
    saveSession({ code: 'KTVZ', playerId: 'abc' }, storage);
    clearSession(storage);
    expect(loadSession(storage)).toBeNull();
  });

  it('ignores corrupt or unexpected values', () => {
    const storage = memoryStorage();
    storage.setItem('whatnow:session', '{not json');
    expect(loadSession(storage)).toBeNull();
    storage.setItem('whatnow:session', JSON.stringify({ code: 1 }));
    expect(loadSession(storage)).toBeNull();
  });

  it('works without storage', () => {
    expect(loadSession(undefined)).toBeNull();
    expect(() => saveSession({ code: 'A', playerId: 'b' }, undefined)).not.toThrow();
  });
});
