import { describe, expect, it } from 'vitest';
import { detectLanguage, otherLanguage, saveLanguage } from './language';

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

describe('detectLanguage', () => {
  it('prefers a saved choice', () => {
    const storage = memoryStorage();
    saveLanguage('bg', storage);
    expect(detectLanguage(storage, ['en-US'])).toBe('bg');
  });

  it('uses the first supported browser language', () => {
    expect(detectLanguage(memoryStorage(), ['de-DE', 'bg-BG', 'en'])).toBe('bg');
    expect(detectLanguage(memoryStorage(), ['en-GB'])).toBe('en');
  });

  it('falls back to English', () => {
    expect(detectLanguage(memoryStorage(), ['fr-FR'])).toBe('en');
    expect(detectLanguage(undefined, [])).toBe('en');
  });

  it('ignores unknown saved values', () => {
    const storage = memoryStorage();
    storage.setItem('whatnow:language', 'xx');
    expect(detectLanguage(storage, ['bg'])).toBe('bg');
  });
});

describe('otherLanguage', () => {
  it('toggles between English and Bulgarian', () => {
    expect(otherLanguage('en')).toBe('bg');
    expect(otherLanguage('bg')).toBe('en');
  });
});
