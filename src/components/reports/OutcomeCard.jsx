// src/components/reports/OutcomeCard.jsx
//
// Findings and outcome (XPAI-166): what the investigation found, the root
// cause and lessons, the actions taken, and the feedback given to the
// reporter. GET /reports/{id}/outcome returns all of it, plus `close_check`
// (what's still missing before the case may be closed) and the allowed
// option lists.
//
// Rules from the backend:
//   - the outcome is one of four values; it is locked while the case is
//     closed (reopen to change it)
//   - actions stay editable after closing
//   - closing needs an outcome and a feedback record: feedback sent to the
//     reporter's mailbox, or "reporter can't be reached" with a reason.
//     Changing the outcome after feedback needs new feedback.
//   - only people do this (report:manage); the reporter never sees the
//     findings, root cause, lessons or actions
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck, MessageSquareReply, Pencil, Plus, Send, Trash2, UserX } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import Input, { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { formatWhen } from './CaseGovernance';

const TEXT_MAX = 5000;
const ACTION_MAX = 2000;
const REASON_MAX = 500;
const KNOWN_ERRORS = ['case_closed', 'disposed', 'outcome_required', 'message_failed', 'action_not_found', 'people_only'];
const OUTCOME_VARIANT = { substantiated: 'danger', partly_substantiated: 'warning', not_substantiated: 'success', unable_to_determine: 'default' };
const ACTION_STATUS_VARIANT = { open: 'info', done: 'success', cancelled: 'default' };

const personName = (p) => (p && typeof p === 'object' ? p.name || p.full_name || p.email || null : p || null);

/** Our label for a server option key, else the server's own. */
const useOptionLabel = () => {
  const { t } = useTranslation('cases');
  return (group, key, fallback) => (key ? t(`outcome.${group}.${key}`, { defaultValue: fallback || key }) : '');
};

/**
 * Props:
 *   report       – the case
 *   canManage    – report:manage: record findings, actions and feedback
 *   onChanged()  – after a change: re-read the timeline
 *   onCheck(cc)  – the latest close_check, for the status control
 * Ref: reload()
 */
const OutcomeCard = forwardRef(({ report, canManage, onChanged, onCheck }, ref) => {
  const { t } = useTranslation('cases');
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    reportsAPI
      .getOutcome(report.id)
      .then((d) => {
        setData(d);
        onCheck?.(d?.close_check || null);
      })
      .catch((err) => setLoadError(describeError(err).summary));
    // onCheck is a setter from the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.id]);
  useEffect(load, [load]);
  useImperativeHandle(ref, () => ({ reload: load }), [load]);

  const errorText = (err) => {
    const { code, summary } = describeError(err);
    return KNOWN_ERRORS.includes(code) ? t(`outcome.errors.${code}`) : summary;
  };
  const updated = (next, message) => {
    setData(next);
    onCheck?.(next?.close_check || null);
    if (message) toast.success(message);
    onChanged?.();
  };

  const closed = report.status === 'closed';
  const check = data?.close_check;

  return (
    <Card id="case-outcome" tabIndex={-1} className="scroll-mt-20 focus:outline-none">
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-accent-fg" aria-hidden="true" />
          {t('outcome.title')}
        </Card.Title>
        <Card.Description>{t('outcome.intro')}</Card.Description>
      </Card.Header>
      <Card.Content className="space-y-6">
        {loadError && <Alert variant="error">{loadError}</Alert>}
        {!data && !loadError && <Skeleton className="h-32 w-full" />}
        {data && (
          <>
            {check && !check.can_close && !closed && (
              <Alert variant="info" title={t('outcome.beforeClose')}>
                <ul className="list-disc ps-5">
                  {(check.missing || []).map((m, i) => (
                    <li key={m}>{t(`outcome.missing.${m}`, { defaultValue: check.messages?.[i] || m })}</li>
                  ))}
                </ul>
              </Alert>
            )}

            <section aria-labelledby="outcome-h" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="outcome-h" className="text-sm font-semibold text-ink">{t('outcome.findings')}</h3>
                {canManage && data.outcome && !editing && !closed && (
                  <Button size="small" variant="ghost" startIcon={Pencil} onClick={() => setEditing(true)} aria-label={t('outcome.editAria')}>
                    {t('outcome.edit')}
                  </Button>
                )}
              </div>
              {editing || (!data.outcome && canManage && !closed) ? (
                editing || data.outcome ? (
                  <OutcomeForm
                    report={report}
                    data={data}
                    errorText={errorText}
                    onCancel={() => setEditing(false)}
                    onSaved={(next) => {
                      setEditing(false);
                      updated(next, t('outcome.saved'));
                    }}
                  />
                ) : (
                  <StartOutcome onStart={() => setEditing(true)} />
                )
              ) : data.outcome ? (
                <OutcomeView outcome={data.outcome} />
              ) : (
                <p className="text-sm text-ink-muted">{t('outcome.none')}</p>
              )}
              {closed && canManage && <p className="text-xs text-ink-muted">{t('outcome.lockedClosed')}</p>}
            </section>

            <ActionsSection report={report} data={data} canManage={canManage} errorText={errorText} onUpdated={updated} />

            <FeedbackSection report={report} data={data} canManage={canManage} errorText={errorText} onUpdated={updated} />
          </>
        )}
      </Card.Content>
    </Card>
  );
});
OutcomeCard.displayName = 'OutcomeCard';

const StartOutcome = ({ onStart }) => {
  const { t } = useTranslation('cases');
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-line p-3">
      <p className="text-sm text-ink-muted">{t('outcome.none')}</p>
      <Button size="small" startIcon={Plus} onClick={onStart}>
        {t('outcome.record')}
      </Button>
    </div>
  );
};

const OutcomeView = ({ outcome }) => {
  const { t } = useTranslation('cases');
  const label = useOptionLabel();
  const rows = [
    ['summary', outcome.summary],
    ['rootCause', outcome.root_cause_category ? [label('rootCause', outcome.root_cause_category, outcome.root_cause_label), outcome.root_cause_text].filter(Boolean).join(' — ') : outcome.root_cause_text],
    ['lessons', outcome.lessons_learned],
  ].filter(([, v]) => v);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={OUTCOME_VARIANT[outcome.outcome] || 'default'}>{label('values', outcome.outcome, outcome.label)}</Badge>
        {outcome.decided_at && (
          <span className="text-xs text-ink-muted">
            {t('outcome.decidedBy', { name: personName(outcome.decided_by) || t('timeline.system'), date: formatWhen(outcome.decided_at) })}
          </span>
        )}
      </div>
      {rows.length > 0 && (
        <dl className="space-y-2">
          {rows.map(([key, value]) => (
            <div key={key}>
              <dt className="text-xs font-semibold uppercase text-ink-muted">{t(`outcome.fields.${key}`)}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-sm text-ink-secondary" dir="auto">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

const OutcomeForm = ({ report, data, errorText, onCancel, onSaved }) => {
  const { t } = useTranslation('cases');
  const label = useOptionLabel();
  const groupId = useId();
  const current = data.outcome || {};
  const [form, setForm] = useState({
    outcome: current.outcome || '',
    summary: current.summary || '',
    root_cause_category: current.root_cause_category || '',
    root_cause_text: current.root_cause_text || '',
    lessons_learned: current.lessons_learned || '',
  });
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldError(null);
    setError(null);
  };
  // A new outcome after feedback: the reporter has to hear about the new one.
  const needsNewFeedback = Boolean(data.feedback && current.outcome && form.outcome && form.outcome !== current.outcome);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.outcome) return setFieldError(t('outcome.pickOutcome'));
    setBusy(true);
    try {
      const body = { outcome: form.outcome };
      ['summary', 'root_cause_category', 'root_cause_text', 'lessons_learned'].forEach((k) => {
        body[k] = form[k].trim() ? form[k].trim() : null;
      });
      onSaved(await reportsAPI.setOutcome(report.id, body));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border border-line bg-sunken p-4">
      <div>
        <p id={groupId} className="mb-2 text-sm font-medium text-ink-secondary">
          {t('outcome.fields.outcome')} <span className="text-danger-fg" aria-hidden="true">*</span>
        </p>
        <div role="radiogroup" aria-labelledby={groupId} aria-required="true" className="grid gap-2 sm:grid-cols-2">
          {(data.options?.outcomes || []).map((o) => (
            <label key={o.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink has-[:checked]:border-line-accent has-[:checked]:bg-accent-soft">
              <input type="radio" name="case-outcome" value={o.key} checked={form.outcome === o.key} onChange={() => set('outcome', o.key)} className="h-4 w-4 accent-[var(--xp-accent)]" />
              {label('values', o.key, o.label)}
            </label>
          ))}
        </div>
        {fieldError && <p className="mt-1 text-xs text-danger-fg">{fieldError}</p>}
      </div>
      {needsNewFeedback && <Alert variant="warning">{t('outcome.newFeedbackNeeded')}</Alert>}
      <Textarea label={t('outcome.fields.summary')} value={form.summary} onChange={(e) => set('summary', e.target.value.slice(0, TEXT_MAX))} maxLength={TEXT_MAX} rows={3} dir="auto" helperText={t('outcome.privateHint')} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <label className="flex flex-col gap-1 text-sm font-medium text-ink-secondary">
          {t('outcome.fields.rootCauseCategory')}
          <select value={form.root_cause_category} onChange={(e) => set('root_cause_category', e.target.value)} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink">
            <option value="">{t('outcome.notSet')}</option>
            {(data.options?.root_causes || []).map((o) => (
              <option key={o.key} value={o.key}>
                {label('rootCause', o.key, o.label)}
              </option>
            ))}
          </select>
        </label>
        <Textarea label={t('outcome.fields.rootCauseText')} value={form.root_cause_text} onChange={(e) => set('root_cause_text', e.target.value.slice(0, TEXT_MAX))} maxLength={TEXT_MAX} rows={2} dir="auto" />
      </div>
      <Textarea label={t('outcome.fields.lessons')} value={form.lessons_learned} onChange={(e) => set('lessons_learned', e.target.value.slice(0, TEXT_MAX))} maxLength={TEXT_MAX} rows={2} dir="auto" />
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={onCancel} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" size="small" isLoading={busy}>
          {t('outcome.save')}
        </Button>
      </div>
    </form>
  );
};

// ─── Actions taken ──────────────────────────────────────────────────────────
const ActionsSection = ({ report, data, canManage, errorText, onUpdated }) => {
  const { t } = useTranslation('cases');
  const label = useOptionLabel();
  const [editing, setEditing] = useState(null); // action id, or 'new'
  const [removing, setRemoving] = useState(null);
  const [rowError, setRowError] = useState(null);
  const actions = data.actions || [];

  const changeStatus = async (action, status) => {
    setRowError(null);
    try {
      onUpdated(await reportsAPI.updateAction(report.id, action.id, { status }), t('outcome.actions.updated'));
    } catch (err) {
      setRowError({ id: action.id, text: errorText(err) });
    }
  };
  const remove = async (action) => {
    setRowError(null);
    try {
      onUpdated(await reportsAPI.removeAction(report.id, action.id), t('outcome.actions.removed'));
      setRemoving(null);
    } catch (err) {
      setRowError({ id: action.id, text: errorText(err) });
    }
  };

  return (
    <section aria-labelledby="actions-h" className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="actions-h" className="text-sm font-semibold text-ink">{t('outcome.actions.title')}</h3>
        {canManage && editing !== 'new' && (
          <Button size="small" variant="ghost" startIcon={Plus} onClick={() => setEditing('new')}>
            {t('outcome.actions.add')}
          </Button>
        )}
      </div>
      {actions.length === 0 && editing !== 'new' && <p className="text-sm text-ink-muted">{t('outcome.actions.none')}</p>}
      {actions.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {actions.map((a) =>
            editing === a.id ? (
              <li key={a.id} className="p-3">
                <ActionForm report={report} data={data} action={a} errorText={errorText} onCancel={() => setEditing(null)} onSaved={(next) => { setEditing(null); onUpdated(next, t('outcome.actions.updated')); }} />
              </li>
            ) : (
              <li key={a.id} className="space-y-2 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">{label('actionType', a.type, a.type_label)}</span>
                      <Badge size="small" variant={ACTION_STATUS_VARIANT[a.status] || 'default'}>{label('actionStatus', a.status, a.status_label)}</Badge>
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-ink-secondary" dir="auto">{a.description}</p>
                    <p className="text-xs text-ink-muted">
                      {[
                        a.owner && t('outcome.actions.ownerIs', { owner: a.owner }),
                        a.due_at && t('outcome.actions.dueOn', { date: formatWhen(a.due_at, { time: false }) }),
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1">
                      <label className="sr-only" htmlFor={`act-status-${a.id}`}>{t('outcome.actions.statusOf', { type: label('actionType', a.type, a.type_label) })}</label>
                      <select id={`act-status-${a.id}`} value={a.status} onChange={(e) => changeStatus(a, e.target.value)} className="h-8 rounded-lg border border-line-strong bg-surface px-2 text-xs text-ink">
                        {(data.options?.action_statuses || []).map((o) => (
                          <option key={o.key} value={o.key}>{label('actionStatus', o.key, o.label)}</option>
                        ))}
                      </select>
                      <Button size="small" variant="ghost" onClick={() => setEditing(a.id)} aria-label={t('outcome.actions.editAria', { type: label('actionType', a.type, a.type_label) })}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button size="small" variant="ghost" onClick={() => setRemoving(a.id)} aria-label={t('outcome.actions.removeAria', { type: label('actionType', a.type, a.type_label) })}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
                {removing === a.id && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-line bg-danger-soft p-2 text-sm text-danger-fg">
                    {t('outcome.actions.removeConfirm')}
                    <span className="flex gap-2">
                      <Button size="small" variant="secondary" onClick={() => setRemoving(null)}>{t('common:actions.cancel')}</Button>
                      <Button size="small" variant="danger" onClick={() => remove(a)}>{t('outcome.actions.remove')}</Button>
                    </span>
                  </div>
                )}
                {rowError?.id === a.id && <Alert variant="error">{rowError.text}</Alert>}
              </li>
            ),
          )}
        </ul>
      )}
      {editing === 'new' && (
        <ActionForm report={report} data={data} errorText={errorText} onCancel={() => setEditing(null)} onSaved={(next) => { setEditing(null); onUpdated(next, t('outcome.actions.added')); }} />
      )}
    </section>
  );
};

const toDateInput = (iso) => (iso ? String(iso).slice(0, 10) : '');

const ActionForm = ({ report, data, action = null, errorText, onCancel, onSaved }) => {
  const { t } = useTranslation('cases');
  const label = useOptionLabel();
  const [form, setForm] = useState({
    type: action?.type || '',
    description: action?.description || '',
    owner: action?.owner || '',
    due: toDateInput(action?.due_at),
    status: action?.status || 'open',
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((x) => ({ ...x, [key]: undefined }));
    setError(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.type) next.type = t('outcome.actions.pickType');
    if (form.description.trim().length < 3) next.description = t('outcome.actions.describeShort');
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = {
      type: form.type,
      description: form.description.trim(),
      owner: form.owner.trim() || null,
      // A date only: stored as midday UTC so it shows the same day everywhere.
      due_at: form.due ? `${form.due}T12:00:00Z` : null,
      status: form.status,
    };
    setBusy(true);
    try {
      onSaved(action ? await reportsAPI.updateAction(report.id, action.id, body) : await reportsAPI.addAction(report.id, body));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-line bg-sunken p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-ink-secondary">
          <span>{t('outcome.actions.type')} <span className="text-danger-fg" aria-hidden="true">*</span></span>
          <select value={form.type} onChange={(e) => set('type', e.target.value)} required aria-invalid={errors.type ? 'true' : undefined} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink">
            <option value="" disabled>{t('outcome.actions.chooseType')}</option>
            {(data.options?.action_types || []).map((o) => (
              <option key={o.key} value={o.key}>{label('actionType', o.key, o.label)}</option>
            ))}
          </select>
          {errors.type && <span className="text-xs font-normal text-danger-fg">{errors.type}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-ink-secondary">
          {t('outcome.actions.status')}
          <select value={form.status} onChange={(e) => set('status', e.target.value)} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink">
            {(data.options?.action_statuses || []).map((o) => (
              <option key={o.key} value={o.key}>{label('actionStatus', o.key, o.label)}</option>
            ))}
          </select>
        </label>
      </div>
      <Textarea label={t('outcome.actions.description')} value={form.description} onChange={(e) => set('description', e.target.value.slice(0, ACTION_MAX))} maxLength={ACTION_MAX} rows={2} required dir="auto" error={errors.description} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('outcome.actions.owner')} value={form.owner} onChange={(e) => set('owner', e.target.value.slice(0, 200))} maxLength={200} dir="auto" helperText={t('outcome.actions.ownerHint')} />
        <label className="flex flex-col gap-1 text-sm font-medium text-ink-secondary">
          {t('outcome.actions.due')}
          <input type="date" value={form.due} onChange={(e) => set('due', e.target.value)} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink" />
        </label>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={onCancel} disabled={busy}>{t('common:actions.cancel')}</Button>
        <Button type="submit" size="small" isLoading={busy}>{action ? t('outcome.actions.save') : t('outcome.actions.add')}</Button>
      </div>
    </form>
  );
};

// ─── Feedback to the reporter ───────────────────────────────────────────────
const FeedbackSection = ({ report, data, canManage, errorText, onUpdated }) => {
  const { t } = useTranslation('cases');
  const label = useOptionLabel();
  const [mode, setMode] = useState(null); // 'send' | 'unreachable'
  const fb = data.feedback;
  const outdated = (data.close_check?.missing || []).includes('feedback_outdated');
  const hasOutcome = Boolean(data.outcome);

  return (
    <section aria-labelledby="feedback-h" className="space-y-3 border-t border-line pt-4">
      <h3 id="feedback-h" className="text-sm font-semibold text-ink">{t('outcome.feedback.title')}</h3>
      {fb ? (
        <div className="space-y-1 text-sm">
          <p className="flex flex-wrap items-center gap-2 text-ink-secondary">
            <Badge size="small" variant={outdated ? 'warning' : 'success'}>
              {t(`outcome.feedback.kind.${fb.kind}`, { defaultValue: fb.kind })}
            </Badge>
            {t('outcome.feedback.byOn', { name: personName(fb.by) || t('timeline.system'), date: formatWhen(fb.at) })}
          </p>
          {fb.outcome && <p className="text-xs text-ink-muted">{t('outcome.feedback.forOutcome', { outcome: label('values', fb.outcome) })}</p>}
          {fb.reason && <p className="whitespace-pre-wrap text-sm text-ink-secondary" dir="auto">{fb.reason}</p>}
          {outdated && <Alert variant="warning">{t('outcome.feedback.outdated')}</Alert>}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">{hasOutcome ? t('outcome.feedback.none') : t('outcome.feedback.needsOutcome')}</p>
      )}

      {canManage && hasOutcome && (!fb || outdated) && !mode && (
        <div className="flex flex-wrap gap-2">
          <Button size="small" startIcon={Send} onClick={() => setMode('send')}>
            {t('outcome.feedback.send')}
          </Button>
          <Button size="small" variant="secondary" startIcon={UserX} onClick={() => setMode('unreachable')}>
            {t('outcome.feedback.unreachable')}
          </Button>
        </div>
      )}
      {mode === 'send' && (
        <SendFeedback report={report} template={data.feedback_template} errorText={errorText} onCancel={() => setMode(null)} onSent={(next) => { setMode(null); onUpdated(next, t('outcome.feedback.sent')); }} />
      )}
      {mode === 'unreachable' && (
        <Unreachable report={report} errorText={errorText} onCancel={() => setMode(null)} onSaved={(next) => { setMode(null); onUpdated(next, t('outcome.feedback.recorded')); }} />
      )}
    </section>
  );
};

const SendFeedback = ({ report, template, errorText, onCancel, onSent }) => {
  const { t } = useTranslation('cases');
  const original = template?.content || '';
  const [content, setContent] = useState(original);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!content.trim()) return setError(t('outcome.feedback.messageRequired'));
    setBusy(true);
    setError(null);
    try {
      // Unchanged: the server sends its template in the reporter's language.
      const edited = content.trim() !== original.trim();
      onSent(await reportsAPI.sendFeedback(report.id, edited ? content.trim() : null));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-2 rounded-lg border border-line bg-sunken p-3">
      <Textarea label={t('outcome.feedback.message')} value={content} onChange={(e) => { setContent(e.target.value.slice(0, TEXT_MAX)); setError(null); }} maxLength={TEXT_MAX} rows={5} required dir="auto" autoFocus helperText={t('outcome.feedback.messageHint')} />
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={onCancel} disabled={busy}>{t('common:actions.cancel')}</Button>
        <Button type="submit" size="small" startIcon={MessageSquareReply} isLoading={busy}>{t('outcome.feedback.sendNow')}</Button>
      </div>
    </form>
  );
};

const Unreachable = ({ report, errorText, onCancel, onSaved }) => {
  const { t } = useTranslation('cases');
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 3) return setFieldError(t('outcome.feedback.reasonShort'));
    setBusy(true);
    setError(null);
    try {
      onSaved(await reportsAPI.feedbackUnreachable(report.id, reason.trim()));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-2 rounded-lg border border-line bg-sunken p-3">
      <Textarea label={t('outcome.feedback.reason')} value={reason} onChange={(e) => { setReason(e.target.value.slice(0, REASON_MAX)); setFieldError(null); }} maxLength={REASON_MAX} rows={2} required dir="auto" autoFocus error={fieldError} helperText={t('outcome.feedback.reasonHint')} />
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={onCancel} disabled={busy}>{t('common:actions.cancel')}</Button>
        <Button type="submit" size="small" isLoading={busy}>{t('outcome.feedback.recordUnreachable')}</Button>
      </div>
    </form>
  );
};

export default OutcomeCard;
