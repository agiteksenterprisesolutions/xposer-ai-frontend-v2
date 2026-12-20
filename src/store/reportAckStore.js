// src/store/reportAckStore.js
//
// The "Before you report" acknowledgement (XPAI-114). The reporter reads the
// page and ticks "I have read and understood this"; the page's
// `content_hash` is kept here and sent as `ack_content_hash` on the next
// POST /reports/init.
//
// Page memory only, on purpose: no localStorage, no cookie. A reload or a new
// tab shows the page again, and each hash is used for one report, so the
// reporter reads the page before every report.
//
// The page also carries the AI notice (XPAI-143). The reporter may choose the
// form without AI: `aiOptOut` goes with the hash as `ai_opt_out` on init, and
// `plainForm` then hides the AI assistant (chat and voice) for that report.
// The choice can't be undone for a report; the next acknowledgement makes a
// new one.
import { create } from 'zustand';

export const useReportAckStore = create((set) => ({
  hash: null,
  /** The organization the page was read for; a hash is only sent there. */
  slug: null,
  /** Chose the form without AI on the page, for the next report. */
  aiOptOut: false,
  /** The report in progress was started without AI: no assistant on screen. */
  plainForm: false,
  acknowledge: (hash, slug = null, { aiOptOut = false } = {}) =>
    set({ hash, slug, aiOptOut: Boolean(aiOptOut), plainForm: Boolean(aiOptOut) }),
  clear: () => set({ hash: null, slug: null, aiOptOut: false }),
}));

/** Whether the next report under `slug` is to be started without AI. */
export const currentAiOptOut = (slug = null) => Boolean(currentAckHash(slug) && useReportAckStore.getState().aiOptOut);

/** The hash to send for a report started under `slug`, or null. */
export const currentAckHash = (slug = null) => {
  const { hash, slug: ackSlug } = useReportAckStore.getState();
  if (!hash) return null;
  if (slug && ackSlug && slug !== ackSlug) return null;
  return hash;
};
