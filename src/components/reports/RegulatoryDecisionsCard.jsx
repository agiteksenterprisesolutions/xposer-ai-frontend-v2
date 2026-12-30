// src/components/reports/RegulatoryDecisionsCard.jsx
//
// Regulatory decisions (XPAI-158): one per regulatory trigger on the case
// (from the report type, a routing rule, or added by hand). For each, a
// person records whether the organization reports the case to the regulator
// (and its reference, e.g. a goAML number) or not, with a reason. A
// correction keeps the earlier decision in the history. The platform never
// contacts a regulator itself.
//
// The server says whether the viewer may decide (`can_decide`,
// report:regulatory_decision); "Add trigger" (report:manage) offers the
// jurisdiction pack's triggers not yet on the case. Closing a case is not
// blocked by a pending decision.
import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Landmark, Plus } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import Input, { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { pickLang } from '../../hooks/usePortal';
import { describeError } from '../../utils/errors';
import { formatWhen } from './CaseGovernance';

const DECISIONS = ['report', 'not_report'];
const REASON_MIN = 3;
const REASON_MAX = 2000;
const REF_MAX = 200;
const KNOWN_ERRORS = ['trigger_not_on_case', 'decision_changed', 'disposed', 'no_jurisdiction_pack', 'unknown_trigger', 'already_flagged', 'people_only'];
const STATUS_VARIANT = { pending: 'warning', report: 'info', not_report: 'default' };

const triggerLabel = (trigger, lang) => pickLang(trigger?.label, lang) || trigger?.code || '';

/**
 * Props:
 *   report     – the case
 *   canManage  – report:manage, for "Add trigger"
 *   onChanged()– after a change: re-read the timeline
 */
const RegulatoryDecisionsCard = ({ report, canManage, onChanged }) => {
  const { t, i18n } = useTranslation('cases');
  const lang = i18n.resolvedLanguage;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [deciding, setDeciding] = useState(null); // trigger code
  const [adding, setAdding] = useState(false);
  const [addCode, setAddCode] = useState('');
  const [addError, setAddError] = useState(null);
  const [addBusy, setAddBusy] = useState(false);
  const addId = useId();

  const load = useCallback(() => {
    setLoadError(null);
    reportsAPI
      .getRegulatoryDecisions(report.id)
      .then(setData)
      .catch((err) => setLoadError(describeError(err).summary));
  }, [report.id]);
  useEffect(load, [load]);

  const decisions = data?.decisions || [];
  const available = data?.available_triggers || [];
  // Nothing on the case and nothing to add: stay out of the way.
  if (data && decisions.length === 0 && !(canManage && available.length > 0)) return null;
  if (loadError && !canManage) return null;

  const errorText = (err) => {
    const { code, summary } = describeError(err);
    if (code === 'decision_changed') load();
    return KNOWN_ERRORS.includes(code) ? t(`regulatory.errors.${code}`) : summary;
  };

  const updated = (next, message) => {
    setData(next);
    toast.success(message);
    onChanged?.();
  };

  const addTrigger = async (event) => {
    event.preventDefault();
    if (!addCode) {
      setAddError(t('regulatory.errors.noTrigger'));
      return;
    }
    setAddBusy(true);
    setAddError(null);
    try {
      updated(await reportsAPI.addRegulatoryTrigger(report.id, addCode), t('regulatory.triggerAdded'));
      setAdding(false);
      setAddCode('');
    } catch (err) {
      setAddError(errorText(err));
    } finally {
      setAddBusy(false);
    }
  };

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <Landmark className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('regulatory.title')}
          {data?.pending > 0 && (
            <Badge variant="warning" size="small">
              {t('regulatory.pendingCount', { count: data.pending })}
            </Badge>
          )}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-4">
        {loadError && <Alert variant="error">{loadError}</Alert>}
        {!data && !loadError && <Skeleton className="h-16 w-full" />}
        {data && <p className="text-xs text-ink-muted">{t('regulatory.intro')}</p>}

        {decisions.length > 0 && (
          <ul className="divide-y divide-line-subtle">
            {decisions.map((d) => (
              <li key={d.code} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink" dir="auto">{triggerLabel(d, lang)}</p>
                    {/* Pack text: `{en, ar}` from a bilingual pack (XPAI-158). */}
                    {d.regulator_name && <p className="text-xs text-ink-muted" dir="auto">{pickLang(d.regulator_name, lang)}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {d.overdue && d.status === 'pending' && (
                      <Badge variant="danger" size="small">{t('regulatory.overdue')}</Badge>
                    )}
                    <Badge variant={STATUS_VARIANT[d.status] || 'default'} size="small">
                      {t(`regulatory.status.${d.status}`, { defaultValue: d.status_label || d.status })}
                    </Badge>
                  </div>
                </div>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
                  {d.status === 'pending' && d.due_at && (
                    <>
                      <dt className="text-ink-muted">{t('regulatory.decideBy')}</dt>
                      <dd className={d.overdue ? 'font-medium text-danger-fg' : 'text-ink-secondary'}>{formatWhen(d.due_at)}</dd>
                    </>
                  )}
                  <dt className="text-ink-muted">{t('regulatory.source')}</dt>
                  <dd className="text-ink-secondary">
                    {t(`regulatory.sources.${String(d.source || '').split(':')[0]}`, { defaultValue: d.source || '—' })}
                  </dd>
                  {d.status !== 'pending' && (d.decided_by?.name || d.decided_at) && (
                    <>
                      <dt className="text-ink-muted">{t('regulatory.decided')}</dt>
                      <dd className="text-ink-secondary">
                        {d.decided_by?.name && d.decided_at
                          ? t('records.byOn', { name: d.decided_by.name, date: formatWhen(d.decided_at, { time: false }) })
                          : d.decided_by?.name || formatWhen(d.decided_at, { time: false })}
                      </dd>
                    </>
                  )}
                  {d.reason && (
                    <>
                      <dt className="text-ink-muted">{t('records.reason')}</dt>
                      <dd className="text-ink-secondary" dir="auto">{d.reason}</dd>
                    </>
                  )}
                  {d.external_reference && (
                    <>
                      <dt className="text-ink-muted">{t('regulatory.reference')}</dt>
                      <dd className="font-mono text-ink-secondary" dir="ltr">{d.external_reference}</dd>
                    </>
                  )}
                </dl>
                {d.history?.length > 0 && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-link">{t('regulatory.earlier', { count: d.history.length })}</summary>
                    <ul className="mt-1 space-y-1">
                      {d.history.map((h, i) => (
                        <li key={i} className="text-ink-muted">
                          {t(`regulatory.status.${h.status}`, { defaultValue: h.status })}
                          {(h.decided_by?.name || h.decided_at) &&
                            ` · ${[h.decided_by?.name, h.decided_at ? formatWhen(h.decided_at, { time: false }) : null].filter(Boolean).join(', ')}`}
                          {h.reason && <span className="block text-ink-secondary" dir="auto">{h.reason}</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {data.can_decide && deciding !== d.code && (
                  <Button variant="secondary" size="small" onClick={() => setDeciding(d.code)}>
                    {d.status === 'pending' ? t('regulatory.decide') : t('regulatory.correct')}
                  </Button>
                )}
                {data.can_decide && deciding === d.code && (
                  <DecisionForm
                    trigger={d}
                    onCancel={() => setDeciding(null)}
                    onSave={async (body) => {
                      const next = await reportsAPI.decideRegulatory(report.id, d.code, body);
                      setDeciding(null);
                      updated(next, t('regulatory.recorded'));
                    }}
                    errorText={errorText}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        {canManage && available.length > 0 && !adding && (
          <Button variant="secondary" size="small" startIcon={Plus} onClick={() => setAdding(true)} fullWidth>
            {t('regulatory.addTrigger')}
          </Button>
        )}
        {canManage && adding && (
          <form className="space-y-2 border-t border-line-subtle pt-3" onSubmit={addTrigger} noValidate>
            <label htmlFor={addId} className="block text-sm font-medium text-ink">
              {t('regulatory.trigger')}
            </label>
            <select
              id={addId}
              value={addCode}
              onChange={(e) => {
                setAddCode(e.target.value);
                setAddError(null);
              }}
              aria-invalid={addError ? 'true' : undefined}
              aria-describedby={addError ? `${addId}-err` : undefined}
              className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-line-accent"
            >
              <option value="">{t('regulatory.chooseTrigger')}</option>
              {available.map((trigger) => {
                const code = typeof trigger === 'string' ? trigger : trigger.code;
                return (
                  <option key={code} value={code}>
                    {typeof trigger === 'string' ? trigger : triggerLabel(trigger, lang)}
                  </option>
                );
              })}
            </select>
            <p className="text-xs text-ink-muted">{t('regulatory.addHint')}</p>
            {addError && (
              <p id={`${addId}-err`} role="alert" className="text-xs text-danger-fg">
                {addError}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="submit" size="small" isLoading={addBusy} className="flex-1">
                {t('regulatory.add')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="small"
                onClick={() => {
                  setAdding(false);
                  setAddCode('');
                  setAddError(null);
                }}
                disabled={addBusy}
              >
                {t('common:actions.cancel')}
              </Button>
            </div>
          </form>
        )}
      </Card.Content>
    </Card>
  );
};

const DecisionForm = ({ trigger, onSave, onCancel, errorText }) => {
  const { t } = useTranslation('cases');
  const groupId = useId();
  const [decision, setDecision] = useState(trigger.status === 'pending' ? '' : trigger.status);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState(trigger.external_reference || '');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!decision) next.decision = t('regulatory.errors.noDecision');
    if (reason.trim().length < REASON_MIN) next.reason = t('regulatory.errors.reasonShort', { count: REASON_MIN });
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({ decision, reason: reason.trim(), externalReference: decision === 'report' ? reference.trim() : '' });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="space-y-2 rounded-lg border border-line-subtle bg-subtle p-3" onSubmit={submit} noValidate>
      <div role="radiogroup" aria-labelledby={`${groupId}-l`} aria-describedby={errors.decision ? `${groupId}-e` : undefined} className="space-y-1">
        <p id={`${groupId}-l`} className="text-sm font-medium text-ink">
          {t('regulatory.question')}
        </p>
        {DECISIONS.map((key) => (
          <label key={key} className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-ink-secondary">
            <input
              type="radio"
              name={`${groupId}-d`}
              value={key}
              checked={decision === key}
              onChange={() => {
                setDecision(key);
                setErrors((e) => ({ ...e, decision: undefined }));
              }}
            />
            {t(`regulatory.option.${key}`)}
          </label>
        ))}
        {errors.decision && (
          <p id={`${groupId}-e`} role="alert" className="text-xs text-danger-fg">
            {errors.decision}
          </p>
        )}
      </div>
      <Textarea
        label={t('regulatory.reason')}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value.slice(0, REASON_MAX));
          setErrors((x) => ({ ...x, reason: undefined }));
        }}
        maxLength={REASON_MAX}
        rows={2}
        required
        dir="auto"
        autoFocus
        error={errors.reason}
        helperText={errors.reason ? undefined : t('regulatory.reasonHint')}
      />
      {decision === 'report' && (
        <Input
          label={t('regulatory.referenceOptional')}
          value={reference}
          onChange={(e) => setReference(e.target.value.slice(0, REF_MAX))}
          maxLength={REF_MAX}
          dir="ltr"
          helperText={t('regulatory.referenceHint')}
        />
      )}
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" size="small" isLoading={busy} className="flex-1">
          {t('regulatory.save')}
        </Button>
        <Button type="button" variant="ghost" size="small" onClick={onCancel} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
      </div>
    </form>
  );
};

export default RegulatoryDecisionsCard;
