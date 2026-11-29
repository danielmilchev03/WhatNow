import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  loadThemePreference,
  resolveTheme,
  saveThemePreference,
  type ThemePreference,
} from '../theme';

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Light/dark switch. Follows the system until the user picks one, then remembers the choice. */
export function ThemeToggle() {
  const { t } = useTranslation();
  const [preference, setPreference] = useState<ThemePreference>(() => loadThemePreference());
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);
  const theme = resolveTheme(preference, systemDark);

  useEffect(() => {
    const query = darkQuery();
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    saveThemePreference(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      className="rounded-full p-2 text-xl"
    >
      {theme === 'dark' ? '☀️' : '🌙'}
    </button>
  );
}
