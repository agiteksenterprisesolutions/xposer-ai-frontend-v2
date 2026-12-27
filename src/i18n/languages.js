// src/i18n/languages.js
//
// The interface languages, kept free of i18next so unit tests can import it.

// Every interface language (XPAI-112). English and Arabic cover the whole app.
// The others translate the reporter side only (REPORTER_NAMESPACES); staff
// screens offer English and Arabic, and any other key falls back to English.
export const ALL_LANGUAGES = [
  { code: 'en', native: 'English', english: 'English', dir: 'ltr', full: true },
  { code: 'ar', native: 'العربية', english: 'Arabic', dir: 'rtl', full: true },
  { code: 'ur', native: 'اردو', english: 'Urdu', dir: 'rtl' },
  { code: 'hi', native: 'हिन्दी', english: 'Hindi', dir: 'ltr' },
  { code: 'bn', native: 'বাংলা', english: 'Bengali', dir: 'ltr' },
  { code: 'tl', native: 'Tagalog', english: 'Tagalog', dir: 'ltr' },
  { code: 'ml', native: 'മലയാളം', english: 'Malayalam', dir: 'ltr' },
];
export const REPORTER_NAMESPACES = ['common', 'public', 'submit', 'form', 'track', 'chat', 'reporter', 'sso'];

// A language is offered only once its test result is published (XPAI-112).
// VITE_LANGUAGES lists the released codes, e.g. "en,ar,ur"; unset means all.
// English is always offered.
export const releasedCodes = (setting, all = ALL_LANGUAGES) => {
  const wanted = String(setting || '').split(',').map((c) => c.trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) return all.map((l) => l.code);
  return all.map((l) => l.code).filter((code) => code === 'en' || wanted.includes(code));
};
