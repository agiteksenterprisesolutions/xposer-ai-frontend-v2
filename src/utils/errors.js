// src/utils/errors.js
//
// One reader for every error shape the API returns:
//
//   400  a business rule  → detail: { message, problems[], warnings? }
//   422  schema validation → detail: [{ loc, msg, type }]
//   403  missing permission → detail: string
//   409  a guard (duplicate, fixed role, still in use) → detail: string
//
// The 400 messages are complete sentences written for whoever is looking at
// the screen. Render them verbatim — rewording them to "Invalid input" throws
// away the part that tells the user what to do.

import i18n from '../i18n';

const fallbackText = () => i18n.t('errors.fallback', { ns: 'common' });

/**
 * The reporter lockout sentence. `retryAfter` is in seconds; shown in whole
 * minutes, rounded up, at least 1.
 */
export const lockedMessage = (retryAfter) =>
  i18n.t('errors.reportLocked', { ns: 'common', count: Math.max(1, Math.ceil((Number(retryAfter) || 60) / 60)) });

/** `{ retryAfter }` when this error (or body) is the reporter lockout, else null. */
export const reporterLockout = (error) => {
  const d = (error?.response ? error.response.data : error)?.detail;
  if (!d || typeof d !== 'object' || d.code !== 'locked') return null;
  const header = Number(error?.response?.headers?.['retry-after']);
  return { retryAfter: Number(d.retry_after) || header || null };
};

/**
 * Normalise an error body into `{ summary, problems }`.
 *
 * Each problem is `{ message, code?, field?, row?, permission?, requires?,
 * stage?, capability? }` — whatever the backend attached is passed through, so
 * a screen can pin a problem to the row, field or stage that caused it.
 */
export function normaliseError(body) {
  const d = body?.detail;

  // 429 from any endpoint that takes a reporter's report password, after 5
  // wrong ones (XPAI-124). Even the right password is refused while locked,
  // so the message never says whether the last one was right.
  if (d && typeof d === 'object' && d.code === 'locked') {
    return { summary: lockedMessage(d.retry_after), problems: [], warnings: [], locked: true, retryAfter: Number(d.retry_after) || null };
  }

  // 400 from a business rule — the useful case.
  if (d && typeof d === 'object' && !Array.isArray(d) && d.message) {
    return {
      summary: d.message,
      problems: Array.isArray(d.problems) ? d.problems : [],
      warnings: Array.isArray(d.warnings) ? d.warnings : [],
      // A single-field refusal, e.g. 409 { code: 'email_exists', field: 'email' }
      // (XPAI-23/24), so a form can show it under that field.
      ...(typeof d.code === 'string' ? { code: d.code } : {}),
      ...(typeof d.field === 'string' ? { field: d.field } : {}),
    };
  }

  // 422 from Pydantic.
  if (Array.isArray(d)) {
    return {
      summary: i18n.t('errors.fieldsNeedFixing', { ns: 'common' }),
      problems: d.map((e) => ({
        field: Array.isArray(e?.loc) ? e.loc.filter((x) => x !== 'body').join('.') : undefined,
        message: e?.msg ?? String(e),
        code: e?.type,
      })),
      warnings: [],
    };
  }

  // 403 / 409 / anything else with a string detail.
  if (typeof d === 'string') return { summary: d, problems: [], warnings: [] };
  if (typeof body?.message === 'string') return { summary: body.message, problems: [], warnings: [] };
  return { summary: fallbackText(), problems: [], warnings: [], fallback: true };
}

/**
 * `normaliseError` for whatever a caller caught. The API modules rethrow either
 * the axios error itself or its `response.data`, so accept both, plus plain
 * Errors from code that never reached the network.
 */
export function describeError(error) {
  const status = error?.response?.status ?? error?.status ?? null;
  const body = error?.response ? error.response.data : error;
  const normalised = normaliseError(body);

  if (normalised.fallback && !error?.response && error?.message && !error?.detail) {
    normalised.summary = error.message;
  }
  const { fallback, ...rest } = normalised;
  return { status, ...rest };
}

/** Just the sentence to show, for places that only have room for one line. */
export const errorSummary = (error) => describeError(error).summary;

/**
 * Answers the server refused (XPAI-97), as `{ fields, messages, summary }`:
 * `fields` maps a question name to its message, `messages` holds any message
 * that names no question. Returns null when the error isn't about answers.
 *
 * Shapes accepted:
 *   400 { code: 'invalid_answers', message, errors }  (current), where
 *       `errors` is { name: msg }, [{ field|name|question|loc, message|msg }]
 *       or ["name: msg" | "msg"]
 *   400 { name: msg }        (before XPAI-97's backend fix)
 *   400 '{"name": "msg"}'    (the same, sent as a JSON string)
 */
export function answerErrors(error) {
  const body = error?.response ? error.response.data : error;
  let d = body?.detail;
  if (typeof d === 'string' && d.trim().startsWith('{')) {
    try { d = JSON.parse(d); } catch { return null; }
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;

  const fields = {};
  const messages = [];
  const add = (field, message) => {
    const text = typeof message === 'string' ? message : Array.isArray(message) ? message.filter((m) => typeof m === 'string').join(' ') : '';
    if (!text) return;
    if (field && !fields[field]) fields[field] = text;
    else if (!field) messages.push(text);
  };

  // 422 INVALID_OPTION (XPAI-267): a choice that isn't one of the question's
  // options. Same `errors` object as 400 invalid_answers.
  if (d.code === 'invalid_answers' || d.code === 'INVALID_OPTION' || (d.errors && d.message)) {
    const errs = d.errors;
    if (Array.isArray(errs)) {
      errs.forEach((e) => {
        if (typeof e === 'string') {
          add(null, e);
        } else if (e && typeof e === 'object') {
          const loc = Array.isArray(e.loc) ? e.loc.filter((x) => x !== 'body' && x !== 'answers').join('.') : e.loc;
          add(e.field ?? e.name ?? e.question ?? e.question_name ?? loc ?? null, e.message ?? e.msg);
        }
      });
    } else if (errs && typeof errs === 'object') {
      Object.entries(errs).forEach(([field, msg]) => add(field, msg));
    }
    return { fields, messages, summary: typeof d.message === 'string' ? d.message : null };
  }

  // The older flat map: only strings, no message/code of its own.
  if (d.message || d.code) return null;
  const entries = Object.entries(d);
  if (!entries.length || !entries.every(([, v]) => typeof v === 'string')) return null;
  entries.forEach(([field, msg]) => add(field, msg));
  return { fields, messages, summary: null };
}
