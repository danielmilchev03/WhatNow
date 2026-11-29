export const LANGUAGES = ['en', 'bg'] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = 'whatnow:language';

const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);

/** The saved choice, else the first supported browser language, else English. */
export function detectLanguage(
  storage: Storage | undefined = safeLocalStorage(),
  browserLanguages: readonly string[] = globalThis.navigator?.languages ?? [],
): Language {
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    if (isLanguage(saved)) return saved;
  } catch {
    // Storage blocked: fall through to the browser languages.
  }
  for (const tag of browserLanguages) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}

export function saveLanguage(language: Language, storage = safeLocalStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, language);
  } catch {
    // Storage blocked: the choice just won't be remembered.
  }
}

/** The language the switcher offers next. */
export function otherLanguage(current: string): Language {
  return current === 'bg' ? 'en' : 'bg';
}

function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
