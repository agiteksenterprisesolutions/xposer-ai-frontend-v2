// src/i18n/index.js
//
// Interface languages (react-i18next). Text lives in src/locales/<lang>/<ns>.json,
// one namespace per area of the app. Every file in those folders is picked up
// on its own; add a namespace by adding the same file under each language.
//
//   const { t } = useTranslation('submit');
//   t('picker.title')                         // submit.json → picker.title
//   t('common:actions.cancel')                // another namespace
//   t('reports', { count })                   // plurals: reports_one, reports_other
//                                             // (Arabic also _zero, _two, _few, _many)
//
// Only interface text is translated here. Content an organization writes
// (report types, questions, packs) comes from the API in the language it was
// written in, until the backend stores translations.
//
// The choice is kept under `xposer-lang` in localStorage. public/boot.js reads the
// same key before first paint, so an Arabic page never flashes left-to-right.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import { ALL_LANGUAGES, releasedCodes } from './languages';

export { ALL_LANGUAGES, REPORTER_NAMESPACES, releasedCodes } from './languages';

const RELEASED = releasedCodes(import.meta.env?.VITE_LANGUAGES);

/** Languages reporters can choose. */
export const LANGUAGES = ALL_LANGUAGES.filter((l) => RELEASED.includes(l.code));
/** Languages the staff and admin screens offer: fully translated ones only. */
export const STAFF_LANGUAGES = LANGUAGES.filter((l) => l.full);
export const STORAGE_KEY = 'xposer-lang';
// Set when the visitor picks a language with the switcher. A portal's default
// language (usePortal) only applies until they do.
export const CHOSEN_KEY = 'xposer-lang-chosen';

// Text loads on demand: a reporter downloads their own language and the
// English fallback, not all seven (XPAI-110, phones on 4G). Vite puts each
// language in one file (vite.config.js, manualChunks), so a language costs one
// request. main.jsx waits for it before the first render.
const files = import.meta.glob('../locales/*/*.json', { import: 'default' });
const NAMESPACES = [...new Set(Object.keys(files).map((path) => path.match(/([^/]+)\.json$/)[1]))];

const lazyLocales = {
  type: 'backend',
  init() {},
  read(lang, ns, callback) {
    const load = files[`../locales/${lang}/${ns}.json`];
    // Reporter-only languages have no staff namespaces; English fills in.
    if (!load) return callback(null, {});
    load().then((messages) => callback(null, messages), (error) => callback(error, null));
  },
};

export const dirFor = (lang) => (ALL_LANGUAGES.find((l) => l.code === lang)?.dir || 'ltr');

const applyToDocument = (lang) => {
  const root = document.documentElement;
  root.setAttribute('lang', lang);
  root.setAttribute('dir', dirFor(lang));
};

/** Settles once the current language and English are loaded. */
export const i18nReady = i18n
  .use(lazyLocales)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    supportedLngs: LANGUAGES.map((l) => l.code),
    nonExplicitSupportedLngs: true, // ar-AE, ar-SA → ar
    load: 'languageOnly',
    fallbackLng: 'en',
    defaultNS: 'common',
    ns: NAMESPACES,
    interpolation: { escapeValue: false }, // React escapes already
    returnNull: false,
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: STORAGE_KEY,
      caches: ['localStorage'],
      // Filipino browsers report `fil`; the Tagalog interface is `tl`.
      convertDetectedLanguage: (lng) => (/^fil\b/i.test(lng) ? 'tl' : lng),
    },
  });

// public/boot.js already set lang and dir before first paint; this confirms
// them once the language has loaded.
i18nReady.then(() => applyToDocument(i18n.resolvedLanguage || 'en'));
i18n.on('languageChanged', (lang) => applyToDocument(i18n.resolvedLanguage || lang));

export default i18n;
