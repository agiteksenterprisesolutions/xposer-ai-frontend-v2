// src/components/reports/ExclusionsCard.jsx
//
// Who is kept off this case (XPAI-153), for report:exclude:
//
//   manual              excluded by hand, with who, when and why; can be lifted
//   automatic           kept off by subject routing (XPAI-30); changed through
//                       the subject controls, not here
//   possible_conflicts  staff whose full name is written in the report. Only a
//                       flag: nothing happens until someone presses Exclude
//   oversight_gap       nobody with organization-wide access can open it
//
// Excluding needs a reason. The person loses the case on their next request,
// everywhere, and is never told; an excluded assignee is replaced. Lifting
// also needs a reason, and leaves the person off if the case is about them.
// Excluding yourself (stepping aside) is allowed: the page then leaves.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ShieldOff, UserX } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { Select, Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { formatWhen } from './CaseGovernance';

const REASON_MIN = 3;
const REASON_MAX = 500;
const KNOWN_ERRORS = ['user_not_found', 'exclude_reporter', 'already_excluded', 'not_excluded', 'people_only'];

const personName = (person) => (person && typeof person === 'object' ? person.name || person.username || null : null);

/**
 * Props:
 *   report         – the case
 *   users          – the organization's people, for "Exclude someone"
 *   currentUserId  – the viewer, so stepping aside can leave the page
 *   onChanged()    – after a change: re-read the case (assignee) and timeline
 *   onLeft()       – the viewer excluded themselves
 */
const ExclusionsCard = ({ report, users = [], currentUserId, onChanged, onLeft }) => {
  const { t } = useTranslation('cases');
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  // The open reason form: { mode: 'exclude' | 'lift', userId, name, pick }.
  // `pick` is true for "Exclude someone", where the person is chosen in the form.
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    reportsAPI
      .getExclusions(report.id)
      .then(setData)
      .catch((err) => setLoadError(describeError(err).summary));
  }, [report.id]);
  useEffect(load, [load]);

  const excludedIds = useMemo(
    () => new Set([...(data?.manual || []), ...(data?.automatic || [])].map((p) => String(p.user_id))),
    [data],
  );
  const choices = useMemo(
    () =>
      users
        .filter((u) => u?.id && u.is_active !== false && !excludedIds.has(String(u.id)))
        .map((u) => ({ value: String(u.id), label: u.full_name || u.username || u.email || String(u.id) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [users, excludedIds],
  );

  const open = (next) => {
    setAction(next);
    setReason('');
    setError(null);
  };
  const close = () => open(null);

  const submit = async (event) => {
    event.preventDefault();
    if (!action?.userId) {
      setError(t('exclusions.errors.noPerson'));
      return;
    }
    const why = reason.trim();
    if (why.length < REASON_MIN) {
      setError(t('exclusions.errors.reasonShort', { count: REASON_MIN }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (action.mode === 'exclude') {
        const next = await reportsAPI.exclude(report.id, { userId: action.userId, reason: why });
        if (String(action.userId) === String(currentUserId)) {
          toast.success(t('exclusions.steppedAside'));
          onLeft?.();
          return;
        }
        setData(next);
        toast.success(next?.reassigned ? t('exclusions.excludedReassigned') : t('exclusions.excluded'));
      } else {
        const next = await reportsAPI.liftExclusion(report.id, { userId: action.userId, reason: why });
        if (next?.still_excluded) toast.info(t('exclusions.stillExcluded'));
        else toast.success(t('exclusions.lifted'));
        load();
      }
      close();
      onChanged?.();
    } catch (err) {
      const { code, summary } = describeError(err);
      setError(KNOWN_ERRORS.includes(code) ? t(`exclusions.errors.${code}`) : summary);
      if (code === 'already_excluded' || code === 'not_excluded') load();
    } finally {
      setBusy(false);
    }
  };

  const reasonForm = (forUserId) =>
    action && action.userId === forUserId && !action.pick && (
      <ReasonForm
        t={t}
        action={action}
        reason={reason}
        setReason={setReason}
        error={error}
        busy={busy}
        onSubmit={submit}
        onCancel={close}
      />
    );

  const manual = data?.manual || [];
  const automatic = data?.automatic || [];
  const conflicts = data?.possible_conflicts || [];

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <ShieldOff className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('exclusions.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-4">
        {loadError && <Alert variant="error">{loadError}</Alert>}
        {!data && !loadError && <Skeleton className="h-16 w-full" />}
        {data && (
          <>
            {data.oversight_gap && (
              <Alert variant="warning" title={t('exclusions.gapTitle')}>
                {t('exclusions.gapBody')}
              </Alert>
            )}

            {conflicts.length > 0 && (
              <section aria-labelledby="excl-conflicts" className="space-y-2">
                <h4 id="excl-conflicts" className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning-fg">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('exclusions.conflicts')}
                </h4>
                <p className="text-xs text-ink-muted">{t('exclusions.conflictsHint')}</p>
                <ul className="space-y-2">
                  {conflicts.map((p) => (
                    <li key={p.user_id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm text-ink" dir="auto">{p.name || p.user_id}</span>
                        <Button
                          variant="secondary"
                          size="small"
                          startIcon={UserX}
                          onClick={() => open({ mode: 'exclude', userId: p.user_id, name: p.name })}
                          aria-label={t('exclusions.excludeName', { name: p.name || p.user_id })}
                        >
                          {t('exclusions.exclude')}
                        </Button>
                      </div>
                      {reasonForm(p.user_id)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby="excl-manual" className="space-y-2">
              <h4 id="excl-manual" className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t('exclusions.manual')}
              </h4>
              {manual.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('exclusions.noneManual')}</p>
              ) : (
                <ul className="space-y-3">
                  {manual.map((p) => {
                    const by = personName(p.excluded_by);
                    const when = p.excluded_at ? formatWhen(p.excluded_at, { time: false }) : null;
                    return (
                      <li key={p.user_id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-ink" dir="auto">{p.name || p.user_id}</span>
                          <Button
                            variant="ghost"
                            size="small"
                            onClick={() => open({ mode: 'lift', userId: p.user_id, name: p.name })}
                            aria-label={t('exclusions.liftName', { name: p.name || p.user_id })}
                          >
                            {t('exclusions.lift')}
                          </Button>
                        </div>
                        {p.reason && (
                          <p className="text-sm text-ink-muted">
                            {t('history.reason')} <span className="text-ink-secondary" dir="auto">{p.reason}</span>
                          </p>
                        )}
                        {(by || when) && (
                          <p className="text-xs text-ink-muted">
                            {by && when ? t('exclusions.byOn', { name: by, date: when }) : by ? t('exclusions.by', { name: by }) : when}
                          </p>
                        )}
                        {reasonForm(p.user_id)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {automatic.length > 0 && (
              <section aria-labelledby="excl-auto" className="space-y-2">
                <h4 id="excl-auto" className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t('exclusions.automatic')}
                </h4>
                <ul className="space-y-1">
                  {automatic.map((p) => (
                    <li key={`${p.user_id}-${p.reason}`} className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-ink" dir="auto">{p.name || p.user_id}</span>
                      <span className="shrink-0 text-xs text-ink-muted">
                        {t(`exclusions.autoReason.${p.reason}`, { defaultValue: p.reason })}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-muted">{t('exclusions.automaticHint')}</p>
              </section>
            )}

            {action?.pick ? (
              <ReasonForm
                t={t}
                action={action}
                reason={reason}
                setReason={setReason}
                error={error}
                busy={busy}
                onSubmit={submit}
                onCancel={close}
                picker={
                  <Select
                    label={t('exclusions.person')}
                    value={action.userId || ''}
                    onChange={(e) => {
                      setAction((a) => ({ ...a, userId: e.target.value }));
                      setError(null);
                    }}
                    options={choices}
                    placeholder={t('exclusions.choose')}
                    required
                  />
                }
              />
            ) : (
              <Button
                variant="secondary"
                size="small"
                startIcon={UserX}
                onClick={() => open({ mode: 'exclude', userId: '', pick: true })}
                fullWidth
              >
                {t('exclusions.excludeSomeone')}
              </Button>
            )}
          </>
        )}
      </Card.Content>
    </Card>
  );
};

const ReasonForm = ({ t, action, reason, setReason, error, busy, onSubmit, onCancel, picker = null }) => {
  const excluding = action.mode === 'exclude';
  return (
    <form className="space-y-2 rounded-lg border border-line-subtle bg-subtle p-3" onSubmit={onSubmit} noValidate>
      {picker}
      <Textarea
        label={excluding ? t('exclusions.excludeReason') : t('exclusions.liftReason')}
        value={reason}
        onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))}
        maxLength={REASON_MAX}
        rows={2}
        required
        dir="auto"
        autoFocus={!picker}
        error={error}
        helperText={error ? undefined : excluding ? t('exclusions.excludeHint') : t('exclusions.liftHint')}
      />
      <div className="flex gap-2">
        <Button type="submit" size="small" variant={excluding ? 'danger' : 'primary'} isLoading={busy} className="flex-1">
          {excluding ? t('exclusions.exclude') : t('exclusions.lift')}
        </Button>
        <Button type="button" variant="ghost" size="small" onClick={onCancel} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
      </div>
    </form>
  );
};

export default ExclusionsCard;
