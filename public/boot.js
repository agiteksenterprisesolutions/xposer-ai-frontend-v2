// public/boot.js
//
// Runs before first paint, before the app bundle. Kept as a file on our own
// origin (not inline in index.html) so a strict Content-Security-Policy
// (script-src 'self', XPAI-228) doesn't need 'unsafe-inline' or a hash.
//
// 1. Interface language, so Arabic never flashes left-to-right.
//    src/i18n reads and writes the same key.
// 2. Theme, so the page never flashes the wrong palette. This is the source
//    of truth for the initial value: the theme store reads the data-theme set
//    here rather than resolving it a second time. Light is the default. The
//    phone's status bar colour (theme-color) follows it.
(function () {
  var root = document.documentElement;
  try {
    // Same codes as ALL_LANGUAGES in src/i18n; Arabic and Urdu are right to left.
    var lang = (localStorage.getItem('xposer-lang') || navigator.language || 'en').toLowerCase();
    lang = lang.indexOf('fil') === 0 ? 'tl' : lang.slice(0, 2); // Filipino browsers say fil
    if (['en', 'ar', 'ur', 'hi', 'bn', 'tl', 'ml'].indexOf(lang) < 0) lang = 'en';
    root.setAttribute('lang', lang);
    root.setAttribute('dir', lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr');
  } catch (e) {}
  var theme = 'light';
  try {
    var stored = localStorage.getItem('xposer-theme');
    if (stored === 'dark') theme = 'dark';
  } catch (e) {}
  root.setAttribute('data-theme', theme);
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', theme === 'dark' ? '#080c14' : '#f6f8fc');
})();
