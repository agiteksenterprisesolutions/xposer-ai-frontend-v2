// src/utils/reportAnswers.js
//
// How a report's answers read on screen. An answer stores the option's
// `value`; the label shown comes from the form the report was filed against
// (reportTypesAPI.formForReport), so an option renamed or removed later still
// reads as what the reporter chose.
import i18n from '../i18n';
import { parseISO } from 'date-fns';
import { formatDate, formatDateTime } from './formatters';
import { formatCurrencyAnswer, isCurrencyAnswer, labelForValue } from './reportTypes';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

/** Question name → question, across every section of a form. */
export const questionsByName = (form) =>
  new Map((form?.sections || []).flatMap((section) => section.questions || []).map((q) => [q.name, q]));

/** One answer as text. `question` (optional) supplies option labels. */
export const formatAnswer = (value, question) => {
  const none = i18n.t('form:answers.none');
  const yesNo = (yes) => i18n.t(yes ? 'form:answers.yes' : 'form:answers.no');
  if (isCurrencyAnswer(value)) return formatCurrencyAnswer(value) || none;
  if (value === null || value === undefined || value === '') return none;
  if (typeof value === 'boolean') return yesNo(value);
  // The voice agent stores a yes/no answer as text.
  if (question?.type === 'boolean' && (value === 'true' || value === 'false')) return yesNo(value === 'true');
  const label = (v) => (question?.options?.length ? labelForValue(question.options, v) : v);
  if (Array.isArray(value)) return value.length ? value.map((v) => String(label(v))).join(i18n.t('form:answers.listSeparator')) : none;
  if (typeof value === 'object') return JSON.stringify(value);

  const str = String(label(value));
  if (ISO_DATE.test(str.trim())) {
    if (!str.includes('T')) return formatDate(str);
    // A date & time answer with no offset is the wall-clock time the reporter
    // entered ("2026-12-01T10:00"), not UTC: show it as written (XPAI-97).
    // parseISO reads an offset-less string as local time.
    if (!/(Z|[+-]\d{2}:\d{2})$/.test(str.trim())) return formatDate(parseISO(str.trim()), 'MMM dd, yyyy HH:mm');
    return formatDateTime(str);
  }
  return str;
};

/**
 * `form_data` as `[{ key, label, value, question }]`, in the form's own order
 * (sections, then questions); answers the form doesn't know go last, labelled
 * from their key.
 */
export const orderedAnswers = (formData, form) => {
  const entries = Object.entries(formData || {});
  const sections = [...(form?.sections || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const position = new Map();
  sections.forEach((section, s) => {
    [...(section.questions || [])]
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .forEach((q, i) => position.set(q.name, [s, i]));
  });
  const questions = questionsByName(form);
  const rank = (key) => position.get(key) || [Infinity, 0];
  return entries
    .map(([key, value], index) => ({ key, value, question: questions.get(key), index }))
    .sort((a, b) => {
      const [as, ai] = rank(a.key);
      const [bs, bi] = rank(b.key);
      return as - bs || ai - bi || a.index - b.index;
    })
    .map(({ key, value, question }) => ({
      key,
      value,
      question,
      label: question?.label || key.replace(/_/g, ' '),
    }));
};
