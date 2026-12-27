// src/utils/answerDates.js
//
// Local-time helpers for date and date-time answers, shared by the reporter
// form and staff manual entry (XPAI-119).

/** "YYYY-MM-DDTHH:MM" → { date, time }. */
export const splitDateTime = (value) => {
  const [datePart = '', timePart = ''] = String(value ?? '').split('T');
  return { date: datePart, time: timePart.slice(0, 5) };
};

/** Now in local time, as an ISO string without the zone ("YYYY-MM-DDTHH:MM:SS.sssZ" shifted). */
export const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString();

// `today` in a date bound is resolved here, at render, as the server does.
export const localToday = () => localNow().split('T')[0];
export const resolveDateBound = (bound) => (bound === 'today' ? localToday() : bound || null);
