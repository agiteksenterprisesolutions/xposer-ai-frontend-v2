// src/utils/checkins.js
//
// Check-ins with the reporter after a case is closed (XPAI-130). The schedule
// is a list of whole months after closure, e.g. [3, 6, 12, 24]; [] means no
// check-ins. Set for the organization, overridable per entity.
import i18n from '../i18n';

export const CHECKIN_MONTHS_MAX = 120;
export const CHECKIN_COUNT_MAX = 12;

/** [3, 6, 12] → "3, 6, 12" for the text box. */
export const formatMonths = (months) => (Array.isArray(months) ? months.join(', ') : '');

/**
 * "3, 6, 12" → { months: [3, 6, 12] }, sorted and without repeats; empty → [].
 * Otherwise { error } with the message to show.
 */
export const parseMonths = (text) => {
  const parts = String(text ?? '')
    .split(/[\s,،;]+/)
    .filter(Boolean);
  if (!parts.every((p) => /^\d+$/.test(p))) return { error: i18n.t('entities:errors.checkinMonths') };
  const months = [...new Set(parts.map((p) => Number.parseInt(p, 10)))].sort((a, b) => a - b);
  if (months.some((m) => m < 1 || m > CHECKIN_MONTHS_MAX)) return { error: i18n.t('entities:errors.checkinMonths') };
  if (months.length > CHECKIN_COUNT_MAX) return { error: i18n.t('entities:errors.checkinCount', { count: CHECKIN_COUNT_MAX }) };
  return { months };
};

/** For display: "3, 6, 12 and 24 months after closing", or "No check-ins". */
export const monthsText = (months) => {
  if (!Array.isArray(months)) return null;
  if (!months.length) return i18n.t('entities:values.noCheckins');
  const list = new Intl.ListFormat(i18n.resolvedLanguage === 'ar' ? 'ar' : 'en', { type: 'conjunction' }).format(months.map(String));
  return i18n.t('entities:values.checkinMonths', { list, count: months[months.length - 1] });
};
