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
//
// "Exclude someone" picks from GET /exclusions/candidates: every active staff
// account, searched on the server, with those who can't be excluded greyed out
// with the server's reason (filed the case, already excluded).
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, Search, ShieldOff, UserX } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import Input, { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { formatWhen } from './CaseGovernance';

const REASON_MIN = 3;
const REASON_MAX = 500;
// Automatic reasons that change by confirming or dismissing a subject.
const SUBJECT_REASONS = ['subject', 'possible_subject', 'direct_report'];
const KNOWN_ERRORS = ['user_not_found', 'exclude_reporter', 'already_excluded', 'not_excluded', 'people_only'];
const PICK_LIMIT = 50;

const personName = (person) => (person && typeof person === 'object' ? person.name || person.username || null : null);

/**
 * Props:
 *   report         – the case
 *   currentUserId  – the viewer, so stepping aside can leave the page
 *   onChanged()    – after a change: re-read the case (assignee) and timeline
 *   onLeft()       – the viewer excluded themselves
 */
const ExclusionsCard = ({ report, currentUserId, onChanged, onLeft }) => {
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
                {/* Only subject routing is changed through the subjects; the
                    bypassed owner and a retaliation chain come from the
                    reporter's answers and the escalation policy. */}
                {automatic.some((p) => SUBJECT_REASONS.includes(p.reason)) && (
                  <p className="text-xs text-ink-muted">{t('exclusions.automaticHint')}</p>
                )}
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
                  <PersonPicker
                    t={t}
                    reportId={report.id}
                    // Re-read after a refusal (already_excluded), so the row greys out.
                    refreshKey={data}
                    selectedId={action.userId}
                    onSelect={(person) => {
                      setAction((a) => ({ ...a, userId: person.id, name: person.full_name || person.username }));
                      setError(null);
                    }}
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

/**
 * "Person to exclude": a server-side search over the candidates endpoint. Those
 * who can be picked come first; the rest are greyed out with the reason the
 * save would give, and stay focusable (aria-disabled) so that reason is heard.
 */
const PersonPicker = ({ t, reportId, refreshKey, selectedId, onSelect }) => {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null); // { items, total, canExclude }
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const requestRef = useRef(0);
  const labelId = useId();

  // Debounced; a stale answer never overwrites a newer one.
  useEffect(() => {
    const ticket = ++requestRef.current;
    setLoading(true);
    const timer = setTimeout(() => {
      reportsAPI
        .getExclusionCandidates(reportId, { q: query.trim() || undefined, limit: PICK_LIMIT })
        .then((res) => {
          if (ticket !== requestRef.current) return;
          setResult({
            items: Array.isArray(res?.items) ? res.items : [],
            total: res?.total ?? 0,
            canExclude: res?.can_exclude ?? 0,
          });
          setLoadError(null);
        })
        .catch((err) => {
          if (ticket !== requestRef.current) return;
          setLoadError(describeError(err).summary);
        })
        .finally(() => {
          if (ticket === requestRef.current) setLoading(false);
        });
    }, query ? 300 : 0);
    return () => clearTimeout(timer);
  }, [reportId, query, refreshKey]);

  const items = result?.items || [];
  const reasonFor = (person) => {
    if (person.can_exclude) {
      return person.kept_off === 'automatic' ? t('exclusions.pick.keptOffSubject') : null;
    }
    if (person.code === 'already_excluded') return t('exclusions.pick.alreadyOff');
    if (person.code === 'exclude_reporter') return t('exclusions.errors.exclude_reporter');
    return person.message || t('exclusions.pick.cantExclude');
  };

  return (
    <div className="space-y-2">
      <span id={labelId} className="block text-sm font-medium text-ink">
        {t('exclusions.person')}
      </span>
      <Input
        label={t('exclusions.pick.search')}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        startAdornment={<Search className="h-4 w-4 text-ink-subtle" aria-hidden="true" />}
      />
      {loadError ? (
        <Alert variant="error">{loadError}</Alert>
      ) : (
        <>
          <p className="text-xs text-ink-muted" role="status" aria-live="polite">
            {loading
              ? t('exclusions.pick.loading')
              : result
                ? t('exclusions.pick.counts', { count: result.canExclude, total: result.total })
                : ''}
          </p>
          <div
            role="group"
            aria-labelledby={labelId}
            aria-busy={loading}
            className="max-h-64 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line-subtle bg-surface"
          >
            {loading && !result && (
              <div className="space-y-2 p-3" aria-hidden="true">
                <Skeleton.Text size="sm" className="w-36" />
                <Skeleton.Text size="sm" className="w-28" />
              </div>
            )}
            {result && items.length === 0 && (
              <p className="p-3 text-sm text-ink-muted">{query ? t('exclusions.pick.noMatch') : t('exclusions.pick.none')}</p>
            )}
            {items.map((person) => {
              const name = person.full_name || person.username || person.email || person.id;
              const selected = String(person.id) === String(selectedId);
              const note = reasonFor(person);
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={selected}
                  aria-disabled={!person.can_exclude}
                  onClick={() => person.can_exclude && onSelect(person)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-start transition-colors ${
                    !person.can_exclude ? 'cursor-not-allowed' : selected ? 'bg-accent-soft' : 'hover:bg-subtle'
                  }`}
                >
                  {/* Greyed out with lighter theme inks, not opacity, so the text
                      keeps its contrast. */}
                  <span className="min-w-0">
                    <span
                      className={`block truncate text-sm font-medium ${person.can_exclude ? 'text-ink' : 'text-ink-muted'}`}
                      dir="auto"
                    >
                      {name}
                    </span>
                    {person.email && person.email !== name && (
                      <span className={`block truncate text-xs ${person.can_exclude ? 'text-ink-muted' : 'text-ink-subtle'}`} dir="auto">
                        {person.email}
                      </span>
                    )}
                    {note && (
                      <span className={`block text-xs ${person.can_exclude ? 'text-ink-muted' : 'text-warning-fg'}`} dir="auto">
                        {note}
                      </span>
                    )}
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-accent-fg" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          {result && result.total > items.length && (
            <p className="text-xs text-ink-muted">{t('exclusions.pick.more', { shown: items.length, total: result.total })}</p>
          )}
        </>
      )}
    </div>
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
