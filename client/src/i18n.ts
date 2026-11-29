import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { detectLanguage } from './language';
import bg from './locales/bg.json';
import en from './locales/en.json';

// English is the source language and the fallback. Add a language by adding
// src/locales/<lang>.json, registering it in `resources` and in LANGUAGES (language.ts).
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, bg: { translation: bg } },
  lng: detectLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
