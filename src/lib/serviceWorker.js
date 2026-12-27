// src/lib/serviceWorker.js
//
// Registers public/sw.js in production builds (XPAI-110). It keeps the app's
// own static files on the phone, never API data; see the file for the rules.
// Not in development: Vite serves unbundled modules there, and a cache would
// only get in the way.
export const registerServiceWorker = () => {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('Service worker not registered:', error?.message || error);
    });
  });
};
