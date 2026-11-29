import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { otherLanguage, saveLanguage } from '../language';

/** EN / БГ toggle. Card data stays in its source language; only the interface changes. */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  const toggle = () => {
    const next = otherLanguage(i18n.language);
    saveLanguage(next);
    void i18n.changeLanguage(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t('language.switchTo')}
      className="rounded-full p-2 text-sm font-semibold"
    >
      {t('language.label')}
    </button>
  );
}
