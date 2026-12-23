// src/utils/contentLang.js
//
// Text that comes from the API as written (report type names, questions,
// categories, "Before you report" guidance) is not translated: it is in
// whatever language the organization wrote it, English for now (02-Dec
// decision). On an Arabic screen it must still be marked and isolated
// (XPAI-229, WCAG 3.1.2 and 1.3.2):
//
// - `contentLang(text)` gives its `lang`: Arabic if it has Arabic letters,
//   English otherwise. A tenant that writes Arabic content gets "ar".
// - `isolate(text)` wraps it in Unicode first-strong isolates for strings that
//   go into a sentence (toasts, "A, B and 3 more"), so an English name and
//   its punctuation don't get reordered inside Arabic text. In JSX, use
//   <bdi lang={contentLang(text)}> instead.

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export const contentLang = (text) => (ARABIC.test(String(text ?? '')) ? 'ar' : 'en');

export const isolate = (text) => `\u2068${text ?? ''}\u2069`;
