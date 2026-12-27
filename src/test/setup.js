// Vitest setup (XPAI-49). The unit tests run in Node, without a DOM, and
// src/i18n sets <html lang dir> as it loads. Tests of pure logic don't need
// translations, so i18n is a stub whose t() returns the key.
import { vi } from 'vitest';

vi.mock('../i18n', () => {
  const i18n = {
    language: 'en',
    resolvedLanguage: 'en',
    t: (key) => key,
    on: () => {},
    off: () => {},
    changeLanguage: async () => {},
  };
  return {
    default: i18n,
    LANGUAGES: [
      { code: 'en', dir: 'ltr', full: true },
      { code: 'ar', dir: 'rtl', full: true },
      { code: 'ur', dir: 'rtl' },
    ],
    STAFF_LANGUAGES: [
      { code: 'en', dir: 'ltr', full: true },
      { code: 'ar', dir: 'rtl', full: true },
    ],
    STORAGE_KEY: 'xposer-lang',
    CHOSEN_KEY: 'xposer-lang-chosen',
    dirFor: (lang) => (lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr'),
  };
});
