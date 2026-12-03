// src/utils/reportSession.js
//
// The report an anonymous reporter is filing right now, so a reload in the
// middle of it (or the chat widget on the same page) can carry on:
// { reportNumber, password?, organization_slug? }.
//
// Kept in this tab's sessionStorage only: gone when the tab closes, never
// shared with other tabs, and cleared once the report is submitted. It used to
// live in localStorage ("reportCredentials"), where the report's password
// outlived the visit and anyone using the browser later could open the case.
// Old copies are removed on first use.
const KEY = 'xposer-report-session';
const LEGACY_KEY = 'reportCredentials';

const purgeLegacy = () => {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Storage blocked: nothing to remove.
  }
};

/** The in-progress report's credentials, or null. */
export const readReportCredentials = () => {
  purgeLegacy();
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return value?.reportNumber ? value : null;
  } catch {
    return null;
  }
};

export const saveReportCredentials = (credentials) => {
  purgeLegacy();
  try {
    if (credentials?.reportNumber) sessionStorage.setItem(KEY, JSON.stringify(credentials));
  } catch {
    // Storage full or blocked: the flow still works until a reload.
  }
};

export const clearReportCredentials = () => {
  purgeLegacy();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
};
