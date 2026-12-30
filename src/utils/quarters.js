// src/utils/quarters.js

/** The last eight quarters, newest first: "2026-Q4", … */
export const recentQuarters = () => {
  const now = new Date();
  let year = now.getFullYear();
  let q = Math.floor(now.getMonth() / 3) + 1;
  const out = [];
  for (let i = 0; i < 8; i += 1) {
    out.push(`${year}-Q${q}`);
    q -= 1;
    if (q === 0) {
      q = 4;
      year -= 1;
    }
  }
  return out;
};

/** The calendar day ("YYYY-MM-DD") an instant falls on in `timeZone`, or in UTC. */
const calendarDay = (iso, timeZone) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  if (!timeZone) return date.toISOString().slice(0, 10);
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

/**
 * The first and last day a report period covers, as "YYYY-MM-DD" (XPAI-176).
 * The API sends `first_day`/`last_day`; `end` is the first moment after the
 * period, so the last day is the day before it, in the organization's timezone.
 * Older records (the frozen list) only carry `start`/`end`.
 */
export const periodDays = (period) => {
  if (!period) return { first: null, last: null };
  const first = period.first_day || (period.start ? calendarDay(period.start, period.timezone) : null);
  const last =
    period.last_day ||
    (period.end ? calendarDay(new Date(new Date(period.end).getTime() - 1).toISOString(), period.timezone) : null);
  return { first, last };
};

/** A "YYYY-MM-DD" day as a local Date, so formatting never moves it to another day. */
export const dayToDate = (day) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
};
