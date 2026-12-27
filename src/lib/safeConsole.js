// src/lib/safeConsole.js
//
// No case content in the browser console (XPAI-204). Production builds strip
// console.log and console.debug (vite.config.js). console.error and
// console.warn stay, because they help with support, but an axios error passed
// to them carries the whole request: its body (a report's answers, a
// password) and the address with its query string (a search term). In
// production those are reduced to method, address without the query, and
// status before anything is printed.
const isRequestError = (value) =>
  Boolean(value) && typeof value === 'object' && (value.isAxiosError === true || (value.config && 'request' in value));

const summarise = (error) => {
  const method = error.config?.method ? error.config.method.toUpperCase() : '';
  const url = (error.config?.url || '').split('?')[0];
  const status = error.response?.status ? ` → ${error.response.status}` : '';
  const code = error.response?.data?.detail?.code || error.code || '';
  return `${error.name || 'Error'}: ${[method, url].filter(Boolean).join(' ')}${status}${code ? ` (${code})` : ''}`;
};

export const redactForLog = (value) => (isRequestError(value) ? summarise(value) : value);

export function installSafeConsole() {
  if (!import.meta.env.PROD || typeof console === 'undefined') return;
  for (const level of ['error', 'warn']) {
    const original = console[level].bind(console);
    console[level] = (...args) => original(...args.map(redactForLog));
  }
}
