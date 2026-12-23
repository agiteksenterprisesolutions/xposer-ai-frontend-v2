// src/utils/tasks.js
//
// Task error text (XPAI-162): ours for the documented codes, else the
// server's. A blank title comes back either as `title_required` or as a
// pydantic 422 on `title`.
import { describeError } from './errors';

const KNOWN_ERRORS = ['owner_cannot_work', 'title_required', 'task_closed', 'case_disposed'];

export const taskErrorText = (t, err) => {
  const detail = err?.response?.data?.detail;
  const code =
    detail?.code || (Array.isArray(detail) && detail.some((d) => Array.isArray(d?.loc) && d.loc.includes('title')) ? 'title_required' : null);
  if (KNOWN_ERRORS.includes(code)) return t(`tasks.errors.${code}`, { ns: 'cases' });
  return describeError(err).summary;
};
