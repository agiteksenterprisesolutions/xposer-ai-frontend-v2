// src/components/reports/RetentionDecisionModal.jsx
//
// A reviewer's decision on a closed case whose retention period has ended
// (XPAI-203, retention:review). Nothing is deleted until a person decides:
//
//   anonymise  content and identities go (reporter link, subjects, answers,
//              attachments, messages, free text); category, dates, outcome
//              and SLA results stay and keep counting
//   delete     the same, plus the statistics: only an evidence record stays
//              (number, entity, dates, who approved it)
//   extend     keep it until a new date, then it comes back for review
//
// A reason is required (3–2000). The first two can't be undone, so the
// button names the action and the case number.
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarPlus, EyeOff, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Input, { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';

const RETENTION_ACTIONS = [
  { value: 'anonymise', icon: EyeOff },
  { value: 'delete', icon: Trash2 },
  { value: 'extend', icon: CalendarPlus },
];
const REASON_MIN = 3;
const REASON_MAX = 2000;
const KNOWN_ERRORS = [
  'legal_hold',
  'not_due_for_review',
  'disposed',
  'decision_changed',
  'retain_until_required',
  'retain_until_in_past',
  'disposal_failed',
  'people_only',
];

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

const RetentionDecisionModal = ({ item, onClose, onDecided }) => {
  const { t } = useTranslation('cases');
  const groupId = useId();
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAction('');
    setReason('');
    setUntil('');
    setErrors({});
    setServerError(null);
  }, [item?.id]);

  const submit = async () => {
    const next = {};
    if (!action) next.action = t('retention.decide.errors.noAction');
    if (reason.trim().length < REASON_MIN) next.reason = t('retention.decide.errors.reasonShort', { count: REASON_MIN });
    if (action === 'extend') {
      if (!until) next.until = t('retention.decide.errors.retain_until_required');
      else if (until < tomorrow()) next.until = t('retention.decide.errors.retain_until_in_past');
    }
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      // End of the chosen day, so "keep until 1 March" keeps it through that day.
      const retainUntil = action === 'extend' ? `${until}T23:59:59` : undefined;
      const result = await reportsAPI.retentionDecision(item.id, { action, reason: reason.trim(), retainUntil });
      onDecided?.(item, action, result);
    } catch (err) {
      const { code, summary } = describeError(err);
      if (code === 'retain_until_required' || code === 'retain_until_in_past') setErrors({ until: t(`retention.decide.errors.${code}`) });
      else setServerError(KNOWN_ERRORS.includes(code) ? t(`retention.decide.errors.${code}`) : summary);
    } finally {
      setBusy(false);
    }
  };

  const number = item?.report_number || item?.id;
  const confirmLabel = action ? t(`retention.decide.confirm.${action}`, { number }) : t('retention.decide.confirm.none');

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={busy ? () => {} : onClose}
      title={t('retention.decide.title', { number })}
      size="medium"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button variant={action === 'extend' || !action ? 'primary' : 'danger'} onClick={submit} isLoading={busy}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">{t('retention.decide.intro')}</p>
        <div role="radiogroup" aria-labelledby={`${groupId}-label`} aria-describedby={errors.action ? `${groupId}-err` : undefined} className="space-y-2">
          <p id={`${groupId}-label`} className="text-sm font-medium text-ink">
            {t('retention.decide.what')}
          </p>
          {RETENTION_ACTIONS.map(({ value, icon: Icon }) => (
            <label
              key={value}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                action === value ? 'border-line-accent bg-accent-soft' : 'border-line hover:bg-hover'
              }`}
            >
              <input
                type="radio"
                name={`${groupId}-action`}
                value={value}
                checked={action === value}
                onChange={() => {
                  setAction(value);
                  setErrors((e) => ({ ...e, action: undefined }));
                }}
                className="mt-1"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <Icon className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  {t(`retention.decide.action.${value}`)}
                </span>
                <span className="block text-xs text-ink-muted">{t(`retention.decide.actionHint.${value}`)}</span>
              </span>
            </label>
          ))}
          {errors.action && (
            <p id={`${groupId}-err`} role="alert" className="text-xs text-danger-fg">
              {errors.action}
            </p>
          )}
        </div>
        {action === 'extend' && (
          <Input
            type="date"
            label={t('retention.decide.until')}
            value={until}
            min={tomorrow()}
            onChange={(e) => {
              setUntil(e.target.value);
              setErrors((x) => ({ ...x, until: undefined }));
            }}
            error={errors.until}
            required
          />
        )}
        <Textarea
          label={t('retention.decide.reason')}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value.slice(0, REASON_MAX));
            setErrors((x) => ({ ...x, reason: undefined }));
          }}
          maxLength={REASON_MAX}
          rows={3}
          required
          dir="auto"
          error={errors.reason}
          helperText={errors.reason ? undefined : t('retention.decide.reasonHint')}
        />
        {(action === 'delete' || action === 'anonymise') && (
          <Alert variant="warning">{t('retention.decide.final')}</Alert>
        )}
        {serverError && <Alert variant="error">{serverError}</Alert>}
      </div>
    </Modal>
  );
};

export default RetentionDecisionModal;
