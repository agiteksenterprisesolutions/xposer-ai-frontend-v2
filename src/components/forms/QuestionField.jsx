// src/components/forms/QuestionField.jsx
//
// One report-type question as an input, for staff typing in a report received
// outside the portal (XPAI-119). Answers take the same shapes as the reporter
// form: text, an option value, a list of values, "1"/"0" for yes/no,
// { amount_minor, currency } for money and "YYYY-MM-DDTHH:MM" for a date-time.
// File questions are not rendered: scans are attached to the entry itself.
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import Input, { Select, Textarea } from '../ui/Input';
import { CurrencyField, DateTimeField } from './AnswerFields';
import { normalizeOptions, normalizeValidation, questionKind } from '../../utils/reportTypes';
import { localToday, resolveDateBound } from '../../utils/answerDates';
import { contentLang } from '../../utils/contentLang';

const PHONE_DIGIT_LIMIT = 15;
const cleanPhone = (raw) => {
  const text = String(raw ?? '');
  const plus = text.trimStart().startsWith('+') ? '+' : '';
  return plus + text.replace(/\D/g, '').slice(0, PHONE_DIGIT_LIMIT);
};

const DATE_TIME_KINDS = ['datetime', 'datetime-local', 'date-time'];
const INPUT_TYPE = { email: 'email', phone: 'tel', number: 'number', date: 'date', time: 'time' };

const QuestionField = ({ question, value, onChange, error, disabled = false, defaultCurrency }) => {
  const { t } = useTranslation('form');
  const labelId = useId();
  const kind = questionKind(question);
  if (kind === 'file') return null;

  const required = Boolean(question.required);
  const named = { 'aria-labelledby': labelId };
  const current = value ?? '';
  const rules = normalizeValidation(question.validation);
  const options = normalizeOptions(question.options);

  let field;
  if (kind === 'textarea') {
    field = (
      <Textarea {...named} value={current} onChange={(e) => onChange(e.target.value)} rows={4} required={required} disabled={disabled} error={error} dir="auto" />
    );
  } else if (kind === 'select' || kind === 'radio') {
    field = (
      <Select
        {...named}
        value={current}
        onChange={(e) => onChange(e.target.value)}
        options={options}
        placeholder={t('fields.selectPlaceholder')}
        required={required}
        disabled={disabled}
        error={error}
      />
    );
  } else if (kind === 'multiselect' || kind === 'checkbox') {
    const picked = Array.isArray(value) ? value : [];
    field = (
      <div role="group" aria-labelledby={labelId} className="space-y-2">
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={picked.includes(option.value)}
              onChange={(e) =>
                onChange(e.target.checked ? [...picked, option.value] : picked.filter((v) => v !== option.value))
              }
              disabled={disabled}
              className="h-4 w-4 rounded border-line-strong text-accent-fg focus:ring-accent-ring"
            />
            <span className="text-sm text-ink-secondary" dir="auto" lang={contentLang(option.label)}>
              {option.label}
            </span>
          </label>
        ))}
      </div>
    );
  } else if (kind === 'boolean') {
    const choice = (val, label) => (
      <label className="flex items-center gap-2">
        <input
          type="radio"
          name={labelId}
          checked={String(value) === val || (val === '1' ? value === true : value === false)}
          onChange={() => onChange(val)}
          disabled={disabled}
          className="h-4 w-4 border-line-strong text-accent-fg focus:ring-accent-ring"
        />
        <span className="text-sm text-ink-secondary">{label}</span>
      </label>
    );
    field = (
      <div role="radiogroup" aria-labelledby={labelId} className="flex gap-6">
        {choice('1', t('fields.yes'))}
        {choice('0', t('fields.no'))}
      </div>
    );
  } else if (kind === 'currency') {
    field = (
      <div role="group" aria-labelledby={labelId}>
        <CurrencyField
          value={value && typeof value === 'object' ? value : null}
          defaultCurrency={defaultCurrency}
          disabled={disabled}
          required={required}
          error={error}
          onChange={onChange}
          onBlur={() => {}}
        />
      </div>
    );
  } else if (DATE_TIME_KINDS.includes(kind)) {
    field = (
      <div role="group" aria-labelledby={labelId} className="space-y-1">
        <DateTimeField value={current} disabled={disabled} required={required} error={error} onChange={onChange} onBlur={() => {}} />
      </div>
    );
  } else {
    const isPhone = kind === 'phone';
    const isEmail = kind === 'email';
    field = (
      <Input
        {...named}
        type={INPUT_TYPE[kind] || 'text'}
        value={current}
        onChange={(e) => onChange(isPhone ? cleanPhone(e.target.value) : e.target.value)}
        required={required}
        disabled={disabled}
        error={error}
        title={isPhone ? t('fields.phoneTitle') : undefined}
        inputMode={isPhone ? 'tel' : kind === 'number' ? 'decimal' : undefined}
        dir={isPhone || isEmail ? 'ltr' : 'auto'}
        min={kind === 'number' ? rules.min_value : kind === 'date' ? resolveDateBound(rules.min_date) || undefined : undefined}
        max={kind === 'number' ? rules.max_value : kind === 'date' ? resolveDateBound(rules.max_date) || localToday() : undefined}
      />
    );
  }

  const groupKinds = ['multiselect', 'checkbox', 'boolean'];
  return (
    <div className="space-y-1.5">
      <span id={labelId} className="block text-sm font-medium text-ink">
        <bdi lang={contentLang(question.label)}>{question.label}</bdi>
        {required && <span className="ms-1 text-danger-fg" aria-hidden="true">*</span>}
      </span>
      {field}
      {error && groupKinds.includes(kind) && <p className="text-xs text-danger-fg">{error}</p>}
      {question.help_text && (
        <p className="text-xs text-ink-muted">
          <bdi lang={contentLang(question.help_text)}>{question.help_text}</bdi>
        </p>
      )}
    </div>
  );
};

export default QuestionField;
