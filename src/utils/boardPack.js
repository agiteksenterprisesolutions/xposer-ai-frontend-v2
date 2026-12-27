// src/utils/boardPack.js
//
// Reading the Board pack's numbers (XPAI-177). Every count goes through
// small-number suppression on the server: null (or `suppressed: true`) means
// "fewer than N", where N is the pack's `suppressed_below`.
import i18n from '../i18n';

/** A count as `{ count, hidden }`: a number, `{ count | value, suppressed }` or null. */
export const readCount = (raw) => {
  if (raw === null || raw === undefined) return { count: null, hidden: true };
  if (typeof raw === 'number') return { count: raw, hidden: false };
  if (typeof raw === 'object') {
    const count = raw.count ?? raw.value ?? null;
    return { count, hidden: Boolean(raw.suppressed) || count === null };
  }
  const n = Number(raw);
  return Number.isFinite(n) ? { count: n, hidden: false } : { count: null, hidden: true };
};

/** A ratio (0–1) as `{ value, hidden }`: a number or `{ value, suppressed }`. */
export const readRatio = (raw) => {
  if (raw === null || raw === undefined) return { value: null, hidden: true };
  if (typeof raw === 'number') return { value: raw, hidden: false };
  const value = raw.value ?? raw.rate ?? null;
  return { value, hidden: Boolean(raw.suppressed) || value === null };
};

/**
 * A breakdown as rows `{ key, count, hidden }`, largest first, whether the API
 * sends `{ items: [...] }`, a plain list, or a `{ key: count }` map.
 */
export const readGroup = (raw) => {
  const source = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : null;
  const rows = source
    ? source.map((item) => ({ key: item.key ?? item.value ?? item.name, label: item.label, ...readCount(item) }))
    : raw && typeof raw === 'object'
      ? Object.entries(raw)
          .filter(([key]) => key !== 'total')
          .map(([key, value]) => ({ key, ...readCount(value) }))
      : [];
  return rows.sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
};

/** Whether `user` generated `pack`: they can't review its text (403 own_pack). */
export const isOwnPack = (pack, user) => {
  const by = pack?.created_by;
  if (!by || !user) return false;
  const mine = [user.id, user._id, user.email, user.full_name, user.name].filter(Boolean).map(String);
  if (typeof by === 'object') {
    return [by.id, by._id, by.email].filter(Boolean).some((v) => mine.includes(String(v)));
  }
  return mine.includes(String(by));
};

/** `created_by` / `decided_by` as a name, whether the API sends a name or a person. */
export const byName = (value) =>
  typeof value === 'string' ? value : value?.full_name || value?.name || value?.email || '';

/** "2026-Q4" in words for the current language: "Q4 2026". */
export const quarterText = (quarter) => {
  const m = /^(\d{4})-Q([1-4])$/.exec(quarter || '');
  return m ? i18n.t('quarter', { ns: 'boardPack', year: m[1], q: m[2] }) : quarter || '';
};

/** A key the interface has no words for, as words: "control_failure" → "Control failure". */
export const humanise = (key) => {
  const text = String(key ?? '').replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** "2026-Q4" for today. */
export const currentQuarter = (now = new Date()) => `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;

/** The error body of a `responseType: 'blob'` request, parsed, so describeError can read it. */
export const blobErrorBody = async (error) => {
  const data = error?.response?.data;
  if (!(typeof Blob !== 'undefined' && data instanceof Blob)) return error;
  try {
    return { ...error, response: { ...error.response, data: JSON.parse(await data.text()) } };
  } catch {
    return error;
  }
};
