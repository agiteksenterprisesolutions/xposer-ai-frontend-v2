// src/utils/locale.js
//
// Formatting that follows the interface language. Arabic uses Western digits
// (`-u-nu-latn`): case numbers, amounts and dates stay readable next to
// English text and match what reporters type. Change ARABIC_DIGITS to
// 'arab' for Arabic-Indic digits (٠١٢٣). The reporter-only languages
// (XPAI-112) use Western digits too.
import { enUS, ar, hi, bn } from 'date-fns/locale';
import i18n, { dirFor } from '../i18n';

const ARABIC_DIGITS = 'latn';

/** The active interface language code (en, ar, ur, hi, bn, tl, ml). */
export const currentLanguage = () => i18n.resolvedLanguage || i18n.language || 'en';

/** A BCP 47 tag for Intl (toLocaleString, NumberFormat, DateTimeFormat). */
export const intlLocale = (lang = currentLanguage()) => {
  if (lang === 'ar') return `ar-u-nu-${ARABIC_DIGITS}`;
  if (lang === 'tl') return 'fil'; // Intl knows Tagalog as Filipino
  if (['ur', 'hi', 'bn', 'ml'].includes(lang)) return `${lang}-u-nu-latn`;
  return 'en-US';
};

/**
 * Language codes as one phrase in the reader's language: ["en", "ar"] reads
 * "English and Arabic", or "الإنجليزية والعربية" in Arabic. Used where the site
 * says which languages it offers, so the claim follows VITE_LANGUAGES.
 */
export const languageList = (codes, lang = currentLanguage()) => {
  const locale = intlLocale(lang);
  let names;
  try {
    const display = new Intl.DisplayNames([locale], { type: 'language' });
    // Intl calls Tagalog "Filipino"; the language menu says Tagalog.
    names = codes.map((code) => (code === 'tl' ? 'Tagalog' : display.of(code) || code));
  } catch {
    names = [...codes];
  }
  try {
    return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names);
  } catch {
    return names.join(', ');
  }
};

/** The date-fns locale, for `format(date, pattern, { locale })`. */
// `ar`, not `arSA`: it has the full Gregorian month names (نوفمبر). Arabic
// doesn't abbreviate months, and arSA's short forms (نوفـ) read oddly.
// date-fns has no Urdu, Tagalog or Malayalam locale; those dates read in English.
const DATE_FNS = { ar, hi, bn };
export const dateFnsLocale = (lang = currentLanguage()) => DATE_FNS[lang] || enUS;

/**
 * English date patterns put the month first ("Nov 16, 2026"); Arabic puts
 * the day first and spells the month out ("16 نوفمبر 2026"). Numeric
 * patterns (yyyy-MM-dd, for the API) are returned unchanged.
 */
export const localizeDatePattern = (pattern, lang = currentLanguage()) => {
  if (lang !== 'ar' || !pattern.includes('MMM')) return pattern;
  return pattern
    .replace(/MMMM? d{1,2}, yyyy/, 'd MMMM yyyy')
    .replace(/MMMM? d{1,2}(?!\w)/, 'd MMMM')
    .replace(/(?<!M)MMM(?!M)/, 'MMMM');
};

export const isRtl = (lang = currentLanguage()) => dirFor(lang) === 'rtl';
