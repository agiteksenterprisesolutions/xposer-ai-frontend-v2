// src/utils/interviews.js
//
// Helpers for interview records (XPAI-165).
import { describeError } from './errors';

/** Text in the interface language, falling back to the other one. */
export const pickLang = (value, lang) => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[lang] || value.en || value.ar || '';
};

// Error codes with their own wording (cases ns, interviews.errors.*).
const KNOWN = [
  'interview_final',
  'interview_draft',
  'interview_has_files',
  'case_disposed',
  'interview_empty',
  'unknown_section',
  'too_many_files',
  'built_in_template',
  'not_found',
];

export const interviewErrorText = (t, err) => {
  const code = err?.response?.data?.detail?.code || err?.response?.data?.code;
  if (KNOWN.includes(code)) return t(`interviews.errors.${code}`, { ns: 'cases' });
  return describeError(err).summary;
};

/** The interviewees' names, for the list. */
export const intervieweesOf = (interview) =>
  (interview?.attendees || []).filter((a) => a.part === 'interviewee').map((a) => a.name).filter(Boolean);

const pad = (n) => String(n).padStart(2, '0');
export const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
