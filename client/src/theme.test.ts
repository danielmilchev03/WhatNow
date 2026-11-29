import { describe, expect, it } from 'vitest';
import { loadThemePreference, resolveTheme, saveThemePreference, THEME_STORAGE_KEY } from './theme';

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

describe('theme preference', () => {
  it('defaults to following the system', () => {
    expect(loadThemePreference(memoryStorage())).toBe('system');
    expect(loadThemePreference(undefined)).toBe('system');
  });

  it('remembers an explicit choice', () => {
    const storage = memoryStorage();
    saveThemePreference('dark', storage);
    expect(loadThemePreference(storage)).toBe('dark');
    saveThemePreference('system', storage);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('ignores unknown stored values', () => {
    const storage = memoryStorage();
    storage.setItem(THEME_STORAGE_KEY, 'purple');
    expect(loadThemePreference(storage)).toBe('system');
  });
});

describe('resolveTheme', () => {
  it('follows the system when there is no explicit choice', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('lets an explicit choice win over the system', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
