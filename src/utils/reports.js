// src/utils/reports.js

/**
 * A report stays a draft until the reporter runs the final submit step.
 * The backend tracks that on `submission_status`; older records only carry
 * `status`, so both are checked.
 */
export const isDraftReport = (report) =>
  report?.status === 'draft' || report?.submission_status === 'draft';

/**
 * When the report was received: `submitted_at`. For a report logged by staff
 * (post, in person, phone) that is the received date the officer entered, and
 * `created_at` is only when it was typed in (XPAI-119). Older records without
 * `submitted_at` fall back to `created_at`.
 */
export const reportDate = (report) => report?.submitted_at || report?.created_at || null;

/** Trimmed string, or '' — title and description are both optional. */
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * The report's title, or '' when it has none.
 *
 * Reports filed through the voice agent get a title written for them; ones
 * filed through the multi-step form may have none at all, and every view has
 * to cope with that rather than printing an empty heading or "N/A".
 *
 * Titles the server writes are "<report type> - <YYYY-MM-DD HH:MM>"; the date
 * is shown elsewhere, so that trailing part is dropped. Only that: a hyphen in
 * the name itself stays ("QA TEST XPAI-102", XPAI-88).
 */
const TITLE_DATE_SUFFIX = /\s+-\s+\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\s*$/;
export const getReportTitle = (report) => {
  const title = text(report?.title);
  if (!title) return '';
  return text(title.replace(TITLE_DATE_SUFFIX, '')) || title;
};

/** The report's description, or '' when it has none. */
export const getReportDescription = (report) => text(report?.description);

/**
 * Every piece of free text a reporter gave — title, description, form answers
 * and voice answers — deduplicated. This is what an escalation lookup scans
 * for the names of people on the directory.
 */
export const getReportTexts = (report) => {
  const found = [];
  const collect = (value) => {
    if (typeof value === 'string') {
      const t = value.trim();
      if (t) found.push(t);
    } else if (Array.isArray(value)) {
      value.forEach(collect);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(collect);
    }
  };
  collect(report?.title);
  collect(report?.description);
  collect(report?.form_data);
  (report?.voice_answers || []).forEach((entry) => collect(entry?.answer));
  return [...new Set(found)];
};

// Reports, users, and the other list endpoints all share one envelope, so the
// unwrapping lives in utils/pagination and is re-exported here for callers that
// only deal with reports.
export { DEFAULT_PAGE_SIZE, normalizeListResponse } from './pagination';
export { normalizeListResponse as normalizeReportsResponse } from './pagination';
