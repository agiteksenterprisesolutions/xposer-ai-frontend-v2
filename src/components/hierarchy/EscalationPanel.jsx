// src/components/hierarchy/EscalationPanel.jsx
//
// The escalation policy: what happens when a report is about someone in the
// directory. The backend works it out in order, and the page follows it:
//   A. find who the report is about (the subject) — a name written in the
//      report (always matched since 14 Dec 2026), "My line manager", or a
//      handler;
//   B. keep them off the case — always — and their direct reports (if
//      exclude_direct_reports); the reporter never;
//   C. decide where it goes — a subject at or above `senior_level` goes to
//      `senior_route` (triage, a role, or a level) and is raised to at least
//      `senior_tier`; anyone else goes up their own reporting line.
// There is deliberately no "their own manager" route for senior people:
// that's exactly who the case has to avoid.
//   D. a retaliation concern (XPAI-129) goes to `retaliation_route`, set up
//      the same way (e.g. an "Audit Committee Chair" role). Flagged cases are
//      restricted and keep the reporter's whole management chain off them.
//      Unset, or nobody on it able to take the case: it waits in triage.
//
// One GET brings the settings and every list the selects need. A save sends
// only what changed (clearing the level sends null explicitly). The live
// warnings are worked out here from the loaded lists, so a route that can't
// work shows while it's being chosen, not after saving.
//
// The preview runs the SAVED policy against a real report and changes
// nothing, so it is off while there are unsaved changes.
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, Info, Lock, Play, ShieldAlert } from 'lucide-react';
import { toast } from 'react-toastify';
import { Trans, useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import { isApprovalRequired } from '../../utils/approval';
import PendingApprovalNotice from '../settings/PendingApprovalNotice';
import { orgEscalationAPI } from '../../api/orgEscalation';
import { reportsAPI } from '../../api/reports';
import { normalizeListResponse } from '../../utils/pagination';
import { CONFIDENTIALITY_TIERS } from '../../utils/reportTypes';
import { describeError } from '../../utils/errors';
import { formatDate } from '../../utils/formatters';
import { staffPath } from '../../utils/navigation';
import { useAuthStore } from '../../store/authStore';
import SkippedManagers from '../reports/SkippedManagers';

const fieldClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors hover:border-line-strong focus:border-line-accent disabled:cursor-not-allowed disabled:opacity-60';

// Labels: escalation.routes.<value> (and triage_queueHint).
const ROUTES = [{ value: 'triage_queue' }, { value: 'role' }, { value: 'level' }];

// The reporter's answers to "Does this involve someone senior to you?" and
// where each can send a case when nobody could be identified (XPAI-152).
// Labels: escalation.answers.<key> and escalation.answerDest.<value>.
const ANSWERS = ['line_manager', 'function_head', 'executive', 'control_function', 'audit_committee_member', 'unsure'];
const ANSWER_DESTINATIONS = ['owner', 'backup_owner', 'senior_route', 'board_route', 'triage'];
const DEFAULT_ANSWER_ROUTES = {
  line_manager: 'owner',
  function_head: 'backup_owner',
  executive: 'senior_route',
  control_function: 'senior_route',
  audit_committee_member: 'board_route',
  unsure: 'triage',
};
// Destinations that keep the report type's owner role off the case (unless
// they also receive it): the owner may be the person meant, or answer to them.
const OWNER_LOCKED_OUT = new Set(['senior_route', 'board_route', 'triage']);

const tierLabel = (tier) => CONFIDENTIALITY_TIERS.find((t) => t.value === tier)?.label || tier;

const editableOf = (settings) => ({
  exclude_direct_reports: Boolean(settings?.exclude_direct_reports),
  senior_level: settings?.senior_level || null,
  senior_route: {
    target: settings?.senior_route?.target || 'triage_queue',
    target_ref: settings?.senior_route?.target_ref || null,
  },
  senior_tier: settings?.senior_tier || 'restricted',
  retaliation_route: {
    target: settings?.retaliation_route?.target || 'triage_queue',
    target_ref: settings?.retaliation_route?.target_ref || null,
  },
  // XPAI-152: the board route and the answer table.
  audit_committee_level: settings?.audit_committee_level || null,
  board_route: {
    target: settings?.board_route?.target || 'triage_queue',
    target_ref: settings?.board_route?.target_ref || null,
  },
  answer_routes: { ...DEFAULT_ANSWER_ROUTES, ...(settings?.answer_routes || {}) },
});

/** A route as sent: no target_ref for triage. */
const routeBody = (route) => ({
  target: route.target,
  target_ref: route.target === 'triage_queue' ? null : route.target_ref,
});

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const errorField = (error) => (error?.response?.data ?? error)?.detail?.field || null;

/**
 * The PUT body: only what changed. Clearing the senior level sends null
 * explicitly; while nobody is senior, the route and tier aren't sent — the
 * server keeps them for when a level is set again.
 */
const changesOf = (saved, draft) => {
  const body = {};
  if (saved.exclude_direct_reports !== draft.exclude_direct_reports) body.exclude_direct_reports = draft.exclude_direct_reports;
  if (saved.senior_level !== draft.senior_level) body.senior_level = draft.senior_level;
  if (draft.senior_level) {
    if (!same(saved.senior_route, draft.senior_route)) body.senior_route = routeBody(draft.senior_route);
    if (saved.senior_tier !== draft.senior_tier) body.senior_tier = draft.senior_tier;
  }
  if (!same(saved.retaliation_route, draft.retaliation_route)) body.retaliation_route = routeBody(draft.retaliation_route);
  if (saved.audit_committee_level !== draft.audit_committee_level) body.audit_committee_level = draft.audit_committee_level;
  if (!same(saved.board_route, draft.board_route)) body.board_route = routeBody(draft.board_route);
  // Partial is fine: answers left out keep their destination.
  const answers = {};
  Object.entries(draft.answer_routes).forEach(([answer, dest]) => {
    if (saved.answer_routes[answer] !== dest) answers[answer] = dest;
  });
  if (Object.keys(answers).length) body.answer_routes = answers;
  return body;
};

const Toggle = ({ checked, onChange, disabled, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-10.5 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
      checked ? 'bg-accent' : 'bg-active'
    }`}
  >
    <span
      className={`inline-block h-4.5 w-4.5 rounded-full bg-surface shadow-sm transition-transform ${
        checked ? 'translate-x-5.25 rtl:-translate-x-5.25' : 'translate-x-0.75 rtl:-translate-x-0.75'
      }`}
    />
  </button>
);

const SectionTitle = ({ letter, children }) => (
  <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
    {letter}. {children}
  </h3>
);

const SwitchRow = ({ label, help, checked, onChange, disabled }) => (
  <div className="flex items-start justify-between gap-4">
    <span>
      <span className="block text-sm font-medium text-ink">{label}</span>
      <span className="mt-0.5 block text-xs text-ink-muted">{help}</span>
    </span>
    <Toggle checked={checked} onChange={onChange} disabled={disabled} label={label} />
  </div>
);

const Fixed = ({ children }) => (
  <p className="flex gap-2 rounded-lg bg-subtle px-3 py-2.5 text-sm text-ink-secondary">
    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

const Warning = ({ children }) => (
  <p className="mt-1.5 flex gap-1.5 text-xs text-warning-fg">
    <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

const FieldError = ({ children }) => (children ? <p className="mt-1.5 text-xs text-danger-fg">{children}</p> : null);

const Select = forwardRef(({ id, label, help, children, after, ...props }, ref) => (
  <div>
    <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-secondary">
      {label}
    </label>
    <select id={id} ref={ref} className={fieldClass} {...props}>
      {children}
    </select>
    {help && <p className="mt-1 text-[11px] text-ink-subtle">{help}</p>}
    {after}
  </div>
));
Select.displayName = 'Select';

/**
 * Triage / a role / a level, and the role or level when one is picked. Used
 * for the senior route and the retaliation route (same SeniorRoute shape).
 */
const RoutePicker = ({ name, legend, route, onChange, roles, levels, readOnly, missingRef, fieldError, warnings = [], roleRef, levelRef, levelHelp, groupRef }) => {
  const { t } = useTranslation('hierarchy');
  const roleByCode = new Map(roles.map((r) => [r.code, r]));
  const levelByCode = new Map(levels.map((l) => [l.code, l]));
  const legendId = `${name}-legend`;
  const after = (chooseKey) => (
    <>
      {missingRef && <p className="mt-1.5 text-xs text-ink-muted">{t(chooseKey)}</p>}
      <FieldError>{fieldError}</FieldError>
      {warnings.map((w) => (
        <Warning key={w}>{w}</Warning>
      ))}
    </>
  );
  return (
    <fieldset className="space-y-2">
      <legend id={legendId} className="mb-1 text-xs font-medium text-ink-secondary">{legend}</legend>
      <div ref={groupRef} tabIndex={groupRef ? -1 : undefined} role="radiogroup" aria-labelledby={legendId} className="flex flex-wrap gap-2 outline-none">
        {ROUTES.map((option) => {
          const on = route.target === option.value;
          return (
            <label
              key={option.value}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                on ? 'border-line-accent bg-accent-soft font-medium text-ink' : 'border-line text-ink-secondary hover:border-line-strong'
              } ${readOnly ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={on}
                disabled={readOnly}
                onChange={() => onChange({ target: option.value, target_ref: null })}
                className="accent-accent"
              />
              {t(`escalation.routes.${option.value}`)}
            </label>
          );
        })}
      </div>
      {route.target === 'triage_queue' && (
        <>
          <p className="text-[11px] text-ink-subtle">{t('escalation.routes.triage_queueHint')}</p>
          <FieldError>{fieldError}</FieldError>
        </>
      )}

      {route.target === 'role' && (
        <div className="sm:max-w-sm">
          <Select
            id={`${name}-role`}
            ref={roleRef}
            label={t('member.role')}
            value={route.target_ref || ''}
            onChange={(e) => onChange({ target_ref: e.target.value || null })}
            disabled={readOnly}
            after={after('escalation.c.chooseRoleToSave')}
          >
            <option value="">{t('coverage.chooseRole')}</option>
            {roles.map((role) => (
              <option key={role.code} value={role.code}>
                {role.name}
              </option>
            ))}
            {route.target_ref && !roleByCode.has(route.target_ref) && (
              <option value={route.target_ref}>{t('escalation.c.noLongerAvailable', { code: route.target_ref })}</option>
            )}
          </Select>
        </div>
      )}

      {route.target === 'level' && (
        <div className="sm:max-w-sm">
          <Select
            id={`${name}-level`}
            ref={levelRef}
            label={t('directory.cols.level')}
            value={route.target_ref || ''}
            onChange={(e) => onChange({ target_ref: e.target.value || null })}
            disabled={readOnly}
            help={levelHelp}
            after={after('escalation.c.chooseLevelToSave')}
          >
            <option value="">{t('coverage.chooseLevel')}</option>
            {levels.map((level) => (
              <option key={level.code} value={level.code}>
                {t('escalation.c.levelRank', { level: level.title, rank: level.rank })}
              </option>
            ))}
            {route.target_ref && !levelByCode.has(route.target_ref) && (
              <option value={route.target_ref}>{t('escalation.c.noLongerExists', { code: route.target_ref })}</option>
            )}
          </Select>
        </div>
      )}
    </fieldset>
  );
};

// ── Preview ───────────────────────────────────────────────────────────────────

// Labels: escalation.outcomes.<key>.
const OUTCOMES = {
  normal: { variant: 'default' },
  escalated: { variant: 'info' },
  senior_route: { variant: 'purple' },
  triage: { variant: 'warning' },
  retaliation_route: { variant: 'purple' },
  board_route: { variant: 'purple' },
  answer_route: { variant: 'info' },
};

const OutcomeBadge = ({ outcome }) => {
  const { t } = useTranslation('hierarchy');
  const info = OUTCOMES[outcome]
    ? { ...OUTCOMES[outcome], label: t(`escalation.outcomes.${outcome}`) }
    : { label: outcome, variant: 'default' };
  // Badge has no purple; draw it here so the four outcomes stay apart.
  if (info.variant === 'purple') {
    return (
      <span className="inline-flex items-center rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800 dark:bg-purple-500/20 dark:text-purple-200">
        {info.label}
      </span>
    );
  }
  return <Badge variant={info.variant}>{info.label}</Badge>;
};

const personName = (person) => person?.full_name || person?.name || person?.username || null;

/** The placement note, less the reason the card already shows above it. */
const placementNote = (result) => {
  const note = result.placement?.note?.trim();
  const reason = result.reason?.trim();
  if (!note) return null;
  return (reason && note.startsWith(reason) ? note.slice(reason.length).trim() : note) || null;
};

/**
 * "Goes to": who would actually get the case. `placement` (XPAI-29) is the
 * answer the assignment step gives, so a case that ends up waiting never reads
 * "usual owner"; without it, the destination the policy picked.
 */
const destinationOf = (result, roleName) => {
  const placement = result.placement;
  if (placement?.outcome === 'assigned' && personName(placement.assignee)) {
    return [personName(placement.assignee), placement.role && roleName(placement.role)].filter(Boolean).join(' · ');
  }
  if (placement?.outcome === 'triage') return i18n.t('hierarchy:escalation.dest.triage');
  if (placement?.outcome === 'unassigned') return i18n.t('hierarchy:escalation.dest.waiting');
  const member = result.escalate_to_member;
  if (member) return [member.name, member.designation].filter(Boolean).join(' · ');
  if (result.escalate_to_role) return i18n.t('hierarchy:escalation.dest.role', { role: roleName(result.escalate_to_role) });
  if (result.outcome === 'triage') return i18n.t('hierarchy:escalation.dest.triage');
  return i18n.t('hierarchy:escalation.dest.usualOwner');
};

/**
 * One report's escalation decision. Also the case page's "Escalation route"
 * card (XPAI-29), so both screens read the routing the same way.
 */
export const PreviewResult = ({ label, result, roleName, stepsOpen = false, note = true }) => {
  const { t } = useTranslation('hierarchy');
  const [open, setOpen] = useState(stepsOpen);
  const subjects = result.subjects || [];
  const exclusions = result.exclusions || [];
  const subjectName = (id) => subjects.find((s) => s.member_id === id)?.name || id;
  const steps = result.steps || [];

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      {label && <p className="mb-1.5 text-xs font-medium text-ink-subtle">{label}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <OutcomeBadge outcome={result.outcome} />
        {result.raise_tier_to && <span className="text-xs font-medium text-ink-secondary">{t('escalation.preview.tierTo', { tier: tierLabel(result.raise_tier_to) })}</span>}
      </div>
      {result.reason && <p className="mt-2 text-sm text-ink" dir="auto">{result.reason}</p>}
      {result.hint && <p className="mt-1 text-xs text-ink-muted">{result.hint}</p>}
      {result.escalate_on_subject === false && (
        <p className="mt-1 text-xs text-ink-muted">
          {t('escalation.preview.typeOff')}
        </p>
      )}

      {result.oversight_gap && (
        <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger-fg">
          {t('escalation.preview.oversightGap')}
        </p>
      )}
      {result.needs_review && (
        <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-fg">
          {t('escalation.preview.needsReview')}
        </p>
      )}

      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-ink-muted">{t('escalation.preview.about')}</dt>
        <dd className="text-ink">
          {subjects.length === 0
            ? t('escalation.preview.nobodyInDirectory')
            : subjects.map((s, i) => (
                <span key={s.member_id || i}>
                  {i > 0 && ' · '}
                  <span title={(s.evidence || []).join('\n') || undefined} className={s.evidence?.length ? 'cursor-help underline decoration-dotted underline-offset-2' : ''}>
                    {s.name}
                  </span>
                  {s.status === 'possible' && <span className="text-ink-muted"> {t('escalation.preview.uncertain')}</span>}
                </span>
              ))}
        </dd>
        <dt className="text-ink-muted">{t('escalation.preview.keptOff')}</dt>
        <dd className="text-ink">
          {exclusions.length === 0
            ? t('escalation.preview.nobody')
            : exclusions.map((e, i) => (
                <span key={`${e.name}-${i}`}>
                  {i > 0 && ' · '}
                  {e.name}
                  {e.reason === 'direct_report' && <span className="text-ink-muted"> {t('escalation.preview.reportsTo', { name: subjectName(e.of) })}</span>}
                  {e.reason === 'possible_subject' && <span className="text-ink-muted"> {t('escalation.preview.uncertain')}</span>}
                  {e.reason === 'bypassed_owner' && <span className="text-ink-muted"> {t('escalation.preview.bypassedOwner')}</span>}
                </span>
              ))}
        </dd>
        <dt className="text-ink-muted">{t('escalation.preview.goesTo')}</dt>
        <dd className="font-medium text-ink" dir="auto">
          {destinationOf(result, roleName)}
          {placementNote(result) && <span className="mt-0.5 block text-xs font-normal text-ink-muted">{placementNote(result)}</span>}
        </dd>
        {result.placement && (
          <>
            <dt className="text-ink-muted">{t('escalation.preview.hasItNow')}</dt>
            <dd className="text-ink" dir="auto">
              {personName(result.placement.current_assignee) || t('escalation.preview.nobodyYet')}
            </dd>
          </>
        )}
      </dl>
      {result.skipped_managers?.length > 0 && (
        <div className="mt-3">
          <SkippedManagers skipped={result.skipped_managers} />
        </div>
      )}

      {steps.length > 0 && (
        <div className="mt-3 border-t border-line-subtle pt-3">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-sm font-medium text-link hover:underline"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
            {t('escalation.preview.howDecided', { count: steps.length })}
          </button>
          {open && (
            <ol className="mt-2 list-decimal space-y-1 ps-6 text-sm text-ink-secondary">
              {steps.map((step, i) => (
                <li key={i} dir="auto">{step}</li>
              ))}
            </ol>
          )}
        </div>
      )}
      {note && <p className="mt-3 text-xs text-ink-subtle">{t('escalation.preview.nothingChanged')}</p>}
    </div>
  );
};

// ── Skeleton ──────────────────────────────────────────────────────────────────

/** The panel while the settings load: the same two cards, data stubbed. */
export const EscalationSkeleton = () => {
  const { t } = useTranslation('hierarchy');
  return (
  <div className="space-y-5 pb-20" aria-busy="true">
    <Card>
      <Card.Content className="space-y-6">
        <div className="flex items-start gap-4">
          <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-fg sm:flex">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-ink">{t('tabs.escalation')}</p>
            <Skeleton.Text className="mt-0.5 w-96 max-w-full" />
          </div>
        </div>
        {[1, 3, 3].map((rows, i) => (
          <div key={i} className="space-y-3 border-t border-line-subtle pt-5">
            <Skeleton.Text size="xs" className="w-48" />
            {Array.from({ length: rows }).map((_, j) => (
              <div key={j} className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <Skeleton.Text className="w-64 max-w-full" />
                  <Skeleton.Text size="xs" className="mt-1 w-96 max-w-full" />
                </div>
                <Skeleton className="h-6 w-10.5 rounded-full" />
              </div>
            ))}
          </div>
        ))}
      </Card.Content>
    </Card>
    <Card>
      <Card.Content className="space-y-3">
        <Skeleton.Text className="w-40" />
        <Skeleton className="h-9 w-full rounded-lg" />
      </Card.Content>
    </Card>
  </div>
  );
};

// ── Panel ─────────────────────────────────────────────────────────────────────

const EscalationPanel = ({ canManage, onGoTo, onDirtyChange }) => {
  const { t } = useTranslation('hierarchy');
  const orgSlug = useAuthStore((state) => state.user?.organization_slug);
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({}); // { senior_level, route_ref }
  const [forbidden, setForbidden] = useState(false); // a 403 on save

  const levelRef = useRef(null);
  const roleRef = useRef(null);
  const routeLevelRef = useRef(null);
  const retRouteRef = useRef(null);
  const acLevelRef = useRef(null);
  const boardRouteRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await orgEscalationAPI.get();
      setSettings(data);
      setDraft(editableOf(data));
      setLoadError(null);
    } catch (error) {
      setLoadError(describeError(error).summary);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saved = useMemo(() => (settings ? editableOf(settings) : null), [settings]);
  const dirty = Boolean(saved && draft) && Object.keys(changesOf(saved, draft)).length > 0;

  // Leaving with unsaved changes asks first: the tab (via the page) and the browser.
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ── Preview ──
  const [recent, setRecent] = useState([]);
  const [reportRef, setReportRef] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState(null); // { label, result }
  const [previewError, setPreviewError] = useState(null);

  useEffect(() => {
    reportsAPI
      .getAllReports({ page_size: 25 })
      .then((data) => setRecent(normalizeListResponse(data).items))
      .catch(() => setRecent([]));
  }, []);

  const runPreview = async () => {
    const ref = reportRef.trim();
    if (!ref || dirty) return;
    setPreviewing(true);
    setPreviewError(null);
    try {
      // The previous card stays until the new one arrives.
      const result = await orgEscalationAPI.preview(ref);
      setPreview({ label: ref, result });
    } catch (error) {
      const described = describeError(error);
      // The old card would read as this report's result.
      setPreview(null);
      setPreviewError(described.status === 404 ? t('escalation.preview.notFound') : described.summary);
    } finally {
      setPreviewing(false);
    }
  };

  if (loading && !settings) return <EscalationSkeleton />;
  if (loadError && !settings) {
    return (
      <Alert variant="error" title={t('escalation.loadError')}>
        {loadError}{' '}
        <button type="button" onClick={load} className="font-medium text-link hover:underline">
          {t('common:actions.retry')}
        </button>
      </Alert>
    );
  }

  const readOnly = !canManage || forbidden;
  const levels = settings.available_levels || [];
  const roles = settings.available_roles || [];
  const tiers = settings.tiers || ['standard', 'confidential', 'restricted'];
  const levelByCode = new Map(levels.map((l) => [l.code, l]));
  const roleByCode = new Map(roles.map((r) => [r.code, r]));
  const roleName = (code) => roleByCode.get(code)?.name || code;
  const route = draft.senior_route;
  const seniorLevel = levelByCode.get(draft.senior_level);

  // ── Live warnings, from the loaded lists ──
  const routeWarnings = [];
  if (draft.senior_level && route.target === 'role' && route.target_ref) {
    const role = roleByCode.get(route.target_ref);
    if (role && role.can_handle_cases === false) routeWarnings.push(t('escalation.warn.roleNoCases', { role: role.name }));
    if (role && !(role.cleared_tiers || []).includes(draft.senior_tier)) {
      routeWarnings.push(t('escalation.warn.roleNotCleared', { role: role.name, tier: tierLabel(draft.senior_tier) }));
    }
  }
  if (draft.senior_level && route.target === 'level' && route.target_ref) {
    const level = levelByCode.get(route.target_ref);
    if (level && level.can_receive_escalations === false) {
      routeWarnings.push(t('escalation.warn.levelNoEscalations', { level: level.title }));
    }
    if (level && seniorLevel && level.rank < seniorLevel.rank) {
      routeWarnings.push(t('escalation.warn.juniorLevel'));
    }
  }
  // A role or level route needs its choice before it can be saved.
  const missingRef = Boolean(draft.senior_level) && route.target !== 'triage_queue' && !route.target_ref;

  // Retaliation route (XPAI-129): flagged cases are always restricted.
  const retRoute = draft.retaliation_route;
  const retWarnings = [];
  // Unset is the backend's own problem (no_retaliation_route), listed at the top.
  if (retRoute.target === 'role' && retRoute.target_ref) {
    const role = roleByCode.get(retRoute.target_ref);
    if (role && role.can_handle_cases === false) retWarnings.push(t('escalation.warn.roleNoCases', { role: role.name }));
    if (role && !(role.cleared_tiers || []).includes('restricted')) {
      retWarnings.push(t('escalation.warn.retaliationNotCleared', { role: role.name }));
    }
  }
  if (retRoute.target === 'level' && retRoute.target_ref) {
    const level = levelByCode.get(retRoute.target_ref);
    if (level && level.can_receive_escalations === false) {
      retWarnings.push(t('escalation.warn.retaliationLevelNoEscalations', { level: level.title }));
    }
  }
  const missingRetRef = retRoute.target !== 'triage_queue' && !retRoute.target_ref;

  // Board route (XPAI-152): cases about an Audit Committee member, always
  // restricted.
  const boardRoute = draft.board_route;
  const boardWarnings = [];
  if (boardRoute.target === 'role' && boardRoute.target_ref) {
    const role = roleByCode.get(boardRoute.target_ref);
    if (role && role.can_handle_cases === false) boardWarnings.push(t('escalation.warn.roleNoCases', { role: role.name }));
    if (role && !(role.cleared_tiers || []).includes('restricted')) {
      boardWarnings.push(t('escalation.warn.boardNotCleared', { role: role.name }));
    }
  }
  if (boardRoute.target === 'level' && boardRoute.target_ref) {
    const level = levelByCode.get(boardRoute.target_ref);
    if (level && level.can_receive_escalations === false) {
      boardWarnings.push(t('escalation.warn.boardLevelNoEscalations', { level: level.title }));
    }
  }
  const missingBoardRef = boardRoute.target !== 'triage_queue' && !boardRoute.target_ref;
  // An answer sent to the senior route while nobody is senior still works
  // (the server falls back), but say so.
  const answerNote = (dest) => {
    if (dest === 'senior_route' && !draft.senior_level) return t('escalation.answersNote.noSenior');
    if (dest === 'board_route' && boardRoute.target === 'triage_queue') return t('escalation.answersNote.boardTriage');
    return null;
  };

  const set = (changes) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    setSaveError(null);
  };
  const setRoute = (changes) => set({ senior_route: { ...route, ...changes } });
  const setRetRoute = (changes) => set({ retaliation_route: { ...retRoute, ...changes } });
  const setBoardRoute = (changes) => set({ board_route: { ...boardRoute, ...changes } });

  const save = async () => {
    if (!dirty || missingRef || missingRetRef || missingBoardRef) return;
    setSaving(true);
    setSaveError(null);
    setFieldErrors({});
    try {
      const data = await orgEscalationAPI.update(changesOf(saved, draft));
      setSettings(data);
      setDraft(editableOf(data));
      toast.success(t('escalation.saved'));
    } catch (error) {
      // Held for a second person's approval (XPAI-212): show the policy as it
      // still is; the notice above says what is waiting.
      if (isApprovalRequired(error)) {
        setDraft(saved);
        return;
      }
      const described = describeError(error);
      const code = (error?.response?.data ?? error)?.detail?.code;
      if (described.status === 403) {
        setForbidden(true);
        setSaveError({ summary: t('escalation.forbidden'), problems: [] });
      } else if (code === 'unknown_level') {
        // `field` names the setting (XPAI-152); older answers don't have it.
        const field = errorField(error);
        const key = field === 'audit_committee_level' ? 'ac_level'
          : field === 'board_route' ? 'board_ref'
            : field === 'retaliation_route' ? 'ret_ref'
              : route.target === 'level' && levelByCode.has(draft.senior_level) ? 'route_ref' : 'senior_level';
        setFieldErrors({ [key]: described.summary });
        load();
      } else if (code === 'unknown_role') {
        // Whichever route changed to an unknown role.
        const field = errorField(error);
        const retChanged = !same(saved.retaliation_route, draft.retaliation_route) && retRoute.target === 'role';
        const key = field === 'board_route' ? 'board_ref'
          : field === 'retaliation_route' || (!field && retChanged) ? 'ret_ref' : 'route_ref';
        setFieldErrors({ [key]: described.summary });
      } else if (code === 'board_route_is_chain') {
        setFieldErrors({ board_ref: t('escalation.board.isChain') });
      } else {
        setSaveError(described);
      }
    } finally {
      setSaving(false);
    }
  };

  const focus = (ref) => {
    ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    ref.current?.focus();
  };

  const problemLink = (problem) => {
    const linkClass = 'shrink-0 text-sm font-semibold underline underline-offset-2';
    switch (problem.code) {
      case 'empty_directory':
        return onGoTo ? (
          <button type="button" onClick={() => onGoTo('directory')} className={linkClass}>
            {t('coverage.addPeople')}
          </button>
        ) : null;
      case 'no_senior_level':
        return readOnly ? null : (
          <button type="button" onClick={() => focus(levelRef)} className={linkClass}>
            {t('escalation.fix.setSeniorLevel')}
          </button>
        );
      case 'no_retaliation_route':
        return readOnly ? null : (
          <button type="button" onClick={() => focus(retRouteRef)} className={linkClass}>
            {t('escalation.fix.setRetaliationRoute')}
          </button>
        );
      case 'no_board_route':
        return readOnly ? null : (
          <button type="button" onClick={() => focus(boardRouteRef)} className={linkClass}>
            {t('escalation.fix.setBoardRoute')}
          </button>
        );
      case 'board_route_not_cleared':
        return (
          <Link
            to={`${staffPath(orgSlug, 'roles')}${boardRoute.target === 'role' && boardRoute.target_ref ? `?role=${encodeURIComponent(boardRoute.target_ref)}` : ''}`}
            className={linkClass}
          >
            {t('escalation.fix.rolesPermissions')}
          </Link>
        );
      case 'no_triage_committee':
        return (
          <Link to={staffPath(orgSlug, 'users')} className={linkClass}>
            {t('escalation.fix.giveTriageRole')}
          </Link>
        );
      case 'unknown_level':
        return (
          <button
            type="button"
            onClick={() => focus(
              draft.audit_committee_level && !levelByCode.has(draft.audit_committee_level)
                ? acLevelRef
                : draft.senior_level && !levelByCode.has(draft.senior_level) ? levelRef : routeLevelRef,
            )}
            className={linkClass}
          >
            {t('escalation.fix.level')}
          </button>
        );
      case 'unknown_role':
        return (
          <button type="button" onClick={() => focus(roleRef)} className={linkClass}>
            {t('escalation.fix.role')}
          </button>
        );
      case 'senior_route_not_cleared':
        return (
          <Link
            to={`${staffPath(orgSlug, 'roles')}${route.target === 'role' && route.target_ref ? `?role=${encodeURIComponent(route.target_ref)}` : ''}`}
            className={linkClass}
          >
            {t('escalation.fix.rolesPermissions')}
          </Link>
        );
      default:
        return null;
    }
  };

  const problems = settings.problems || [];
  const directorySize = settings.directory_size;

  return (
    <div className="space-y-5 pb-20">
      <PendingApprovalNotice kinds={['escalation_policy']} />
      <Card>
        <Card.Content className="space-y-6">
          <div className="flex items-start gap-4">
            <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-fg sm:flex">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-ink">{t('tabs.escalation')}</p>
              {directorySize === 0 ? (
                <p className="mt-0.5 text-sm text-ink-muted">
                  {t('escalation.emptyDirectory')}{' '}
                  {onGoTo && (
                    <button type="button" onClick={() => onGoTo('directory')} className="font-medium text-link hover:underline">
                      {t('coverage.openDirectory')}
                    </button>
                  )}
                </p>
              ) : (
                <p className="mt-0.5 text-sm text-ink-muted">
                  {t('escalation.intro')}
                  {directorySize != null && (
                    <span className="font-semibold text-ink"> {t('escalation.directorySize', { count: directorySize })}</span>
                  )}
                </p>
              )}
              {/* Who saved it last; both null until the first save. */}
              {settings.updated_at && (
                <p className="mt-1 text-xs text-ink-subtle">
                  {settings.updated_by?.name
                    ? t('escalation.lastChangedBy', { date: formatDate(settings.updated_at, 'MMM dd, yyyy HH:mm'), name: settings.updated_by.name })
                    : t('escalation.lastChanged', { date: formatDate(settings.updated_at, 'MMM dd, yyyy HH:mm') })}
                </p>
              )}
            </div>
          </div>

          {problems.length > 0 && (
            <ul className="space-y-2">
              {problems.map((problem, index) => {
                const warning = problem.severity === 'warning';
                return (
                  <li
                    key={`${problem.code}-${index}`}
                    className={`flex flex-col gap-1.5 rounded-lg px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between ${
                      warning ? 'bg-warning-soft text-warning-fg' : 'bg-info-soft text-info-fg'
                    }`}
                  >
                    <span className="flex gap-2">
                      {warning ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      {problem.message}
                    </span>
                    {problemLink(problem)}
                  </li>
                );
              })}
            </ul>
          )}

          {/* A. Finding who a report is about */}
          <section className="space-y-3 border-t border-line-subtle pt-5">
            <SectionTitle letter={t('escalation.letters.a')}>{t('escalation.a.title')}</SectionTitle>
            {/* Names are always matched now (XPAI-27): no setting. */}
            <Fixed>
              {t('escalation.a.namesMatched')}
            </Fixed>
          </section>

          {/* B. Keeping them off the case */}
          <section className="space-y-3 border-t border-line-subtle pt-5">
            <SectionTitle letter={t('escalation.letters.b')}>{t('escalation.b.title')}</SectionTitle>
            <Fixed>
              {t('escalation.b.neverSees')}
            </Fixed>
            <Fixed>
              {t('escalation.b.ambiguous')}
            </Fixed>
            <SwitchRow
              label={t('escalation.b.directReportsLabel')}
              help={t('escalation.b.directReportsHelp')}
              checked={draft.exclude_direct_reports}
              onChange={(value) => set({ exclude_direct_reports: value })}
              disabled={readOnly}
            />
          </section>

          {/* C. Where the case goes */}
          <section className="space-y-4 border-t border-line-subtle pt-5">
            <SectionTitle letter={t('escalation.letters.c')}>{t('escalation.c.title')}</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                id="esc-senior-level"
                ref={levelRef}
                label={t('escalation.c.seniorFrom')}
                value={draft.senior_level || ''}
                onChange={(e) => {
                  set({ senior_level: e.target.value || null });
                  setFieldErrors((prev) => ({ ...prev, senior_level: undefined }));
                }}
                disabled={readOnly || levels.length === 0}
                help={t('escalation.c.seniorFromHelp')}
                after={
                  <>
                    {levels.length === 0 && (
                      <p className="mt-1.5 text-xs text-warning-fg">
                        {t('escalation.c.defineLevels')}{' '}
                        {onGoTo && (
                          <button type="button" onClick={() => onGoTo('levels')} className="font-semibold underline underline-offset-2">
                            {t('escalation.c.openLevels')}
                          </button>
                        )}
                      </p>
                    )}
                    <FieldError>{fieldErrors.senior_level}</FieldError>
                  </>
                }
              >
                <option value="">{t('escalation.c.nobodySenior')}</option>
                {levels.map((level) => (
                  <option key={level.code} value={level.code}>
                    {t('escalation.c.levelAndAbove', { level: level.title, rank: level.rank })}
                  </option>
                ))}
                {draft.senior_level && !levelByCode.has(draft.senior_level) && (
                  <option value={draft.senior_level}>{t('escalation.c.noLongerExists', { code: draft.senior_level })}</option>
                )}
              </Select>

              {draft.senior_level && (
                <Select
                  id="esc-senior-tier"
                  label={t('escalation.c.raiseTo')}
                  value={draft.senior_tier}
                  onChange={(e) => set({ senior_tier: e.target.value })}
                  disabled={readOnly}
                  help={t('escalation.c.raiseToHelp')}
                >
                  {tiers.map((tier) => (
                    <option key={tier} value={tier}>
                      {tierLabel(tier)}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            {draft.senior_level && (
              <RoutePicker
                name="esc-route"
                legend={t('escalation.c.seniorGoTo')}
                route={route}
                onChange={(changes) => {
                  setRoute(changes);
                  setFieldErrors((prev) => ({ ...prev, route_ref: undefined }));
                }}
                roles={roles}
                levels={levels}
                readOnly={readOnly}
                missingRef={missingRef}
                fieldError={fieldErrors.route_ref}
                warnings={routeWarnings}
                roleRef={roleRef}
                levelRef={routeLevelRef}
                levelHelp={t('escalation.c.levelHelp')}
              />
            )}

            <p className="rounded-lg bg-subtle px-3 py-2.5 text-sm text-ink-secondary">
              <Trans t={t} i18nKey="escalation.c.belowSenior" components={{ b: <span className="font-semibold text-ink" /> }} />
            </p>
            <p className="text-xs text-ink-muted">
              {t('escalation.c.perType')}
            </p>
          </section>

          {/* D. Retaliation concerns (XPAI-129) */}
          <section className="space-y-3 border-t border-line-subtle pt-5">
            <SectionTitle letter={t('escalation.letters.d')}>{t('escalation.r.title')}</SectionTitle>
            <Fixed>{t('escalation.r.fixed')}</Fixed>
            <RoutePicker
              name="esc-ret-route"
              legend={t('escalation.r.goTo')}
              route={retRoute}
              onChange={(changes) => {
                setRetRoute(changes);
                setFieldErrors((prev) => ({ ...prev, ret_ref: undefined }));
              }}
              roles={roles}
              levels={levels}
              readOnly={readOnly}
              missingRef={missingRetRef}
              fieldError={fieldErrors.ret_ref}
              warnings={retWarnings}
              groupRef={retRouteRef}
            />
          </section>

          {/* E. Cases about an Audit Committee member (XPAI-152) */}
          <section className="space-y-3 border-t border-line-subtle pt-5">
            <SectionTitle letter={t('escalation.letters.e')}>{t('escalation.board.title')}</SectionTitle>
            <Fixed>{t('escalation.board.fixed')}</Fixed>
            <div className="sm:max-w-sm">
              <Select
                id="esc-ac-level"
                ref={acLevelRef}
                label={t('escalation.board.level')}
                value={draft.audit_committee_level || ''}
                onChange={(e) => {
                  set({ audit_committee_level: e.target.value || null });
                  setFieldErrors((prev) => ({ ...prev, ac_level: undefined }));
                }}
                disabled={readOnly || levels.length === 0}
                help={t('escalation.board.levelHelp')}
                after={<FieldError>{fieldErrors.ac_level}</FieldError>}
              >
                <option value="">{t('escalation.board.noLevel')}</option>
                {levels.map((level) => (
                  <option key={level.code} value={level.code}>
                    {t('escalation.c.levelAndAbove', { level: level.title, rank: level.rank })}
                  </option>
                ))}
                {draft.audit_committee_level && !levelByCode.has(draft.audit_committee_level) && (
                  <option value={draft.audit_committee_level}>{t('escalation.c.noLongerExists', { code: draft.audit_committee_level })}</option>
                )}
              </Select>
            </div>
            <RoutePicker
              name="esc-board-route"
              legend={t('escalation.board.goTo')}
              route={boardRoute}
              onChange={(changes) => {
                setBoardRoute(changes);
                setFieldErrors((prev) => ({ ...prev, board_ref: undefined }));
              }}
              roles={roles}
              levels={levels}
              readOnly={readOnly}
              missingRef={missingBoardRef}
              fieldError={fieldErrors.board_ref}
              warnings={boardWarnings}
              groupRef={boardRouteRef}
            />
            <p className="text-xs text-ink-muted">{t('escalation.board.hint')}</p>
          </section>

          {/* F. Nobody identified: the reporter's answer decides (XPAI-152) */}
          <section className="space-y-3 border-t border-line-subtle pt-5">
            <SectionTitle letter={t('escalation.letters.f')}>{t('escalation.answersTitle')}</SectionTitle>
            <p className="text-sm text-ink-muted">{t('escalation.answersIntro')}</p>
            <div className="divide-y divide-line-subtle rounded-lg border border-line">
              {ANSWERS.map((answer) => {
                const dest = draft.answer_routes[answer] || DEFAULT_ANSWER_ROUTES[answer];
                const note = answerNote(dest);
                return (
                  <div key={answer} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <label htmlFor={`esc-answer-${answer}`} className="text-sm font-medium text-ink">
                        {t(`escalation.answers.${answer}`)}
                      </label>
                      <p className="mt-0.5 flex flex-wrap gap-1.5 text-xs text-ink-muted">
                        <span>{dest === 'owner' ? t('escalation.answersTier.confidential') : t('escalation.answersTier.restricted')}</span>
                        {OWNER_LOCKED_OUT.has(dest) && (
                          <Badge size="small" variant="warning">{t('escalation.answersLockedOut')}</Badge>
                        )}
                      </p>
                      {note && <p className="mt-1 text-xs text-ink-muted">{note}</p>}
                    </div>
                    <select
                      id={`esc-answer-${answer}`}
                      className={`${fieldClass} sm:w-56`}
                      value={dest}
                      onChange={(e) => set({ answer_routes: { ...draft.answer_routes, [answer]: e.target.value } })}
                      disabled={readOnly}
                    >
                      {ANSWER_DESTINATIONS.map((value) => (
                        <option key={value} value={value}>{t(`escalation.answerDest.${value}`)}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-ink-muted">{t('escalation.answersLockedOutHelp')}</p>
          </section>

          {readOnly && (
            <p className="text-xs text-ink-subtle">
              <Badge size="small">{t('page.viewOnlyTitle')}</Badge> {t('escalation.viewOnly')}
            </p>
          )}
        </Card.Content>
      </Card>

      {/* D. Try it on a report — against the SAVED policy, so outside the form. */}
      <Card>
        <Card.Header>
          <Card.Title>{t('escalation.d.title', { letter: t('escalation.letters.g') })}</Card.Title>
          <Card.Description>
            {t('escalation.d.description')}
          </Card.Description>
        </Card.Header>
        <Card.Content className="space-y-3">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              runPreview();
            }}
          >
            <input
              value={reportRef}
              onChange={(e) => setReportRef(e.target.value)}
              list="esc-recent-reports"
              placeholder={t('escalation.d.placeholder')}
              aria-label={t('escalation.d.reportNumber')}
              className={`${fieldClass} font-mono sm:flex-1`}
            />
            <datalist id="esc-recent-reports">
              {recent.map((report) => (
                <option key={report.id} value={report.report_number} />
              ))}
            </datalist>
            <Button type="submit" startIcon={Play} isLoading={previewing} disabled={!reportRef.trim() || dirty}>
              {t('escalation.d.preview')}
            </Button>
          </form>
          {dirty && <p className="text-xs text-ink-muted">{t('escalation.d.saveFirst')}</p>}
          {previewError && <p className="text-sm text-danger-fg">{previewError}</p>}
          {preview && <PreviewResult label={preview.label} result={preview.result} roleName={roleName} />}
        </Card.Content>
      </Card>

      {!readOnly && dirty && (
        <div className="sticky bottom-4 z-20 space-y-2">
          {saveError && (
            <Alert variant="error" title={saveError.summary}>
              {saveError.problems?.length > 0 && (
                <ul className="list-disc space-y-1 ps-4">
                  {saveError.problems.map((problem, index) => (
                    <li key={index}>{problem.message}</li>
                  ))}
                </ul>
              )}
            </Alert>
          )}
          <div className="flex flex-col gap-3 rounded-2xl bg-ink px-4 py-3 text-canvas shadow-xl sm:flex-row sm:items-center sm:ps-5">
            <p className="min-w-0 flex-1 text-sm">
              {/* Name the route that is missing its pick (XPAI-129). */}
              {missingRef
                ? t(route.target === 'role' ? 'escalation.bar.chooseRole' : 'escalation.bar.chooseLevel')
                : missingRetRef
                  ? t(retRoute.target === 'role' ? 'escalation.bar.retChooseRole' : 'escalation.bar.retChooseLevel')
                  : missingBoardRef
                    ? t(boardRoute.target === 'role' ? 'escalation.bar.boardChooseRole' : 'escalation.bar.boardChooseLevel')
                    : t('escalation.bar.unsaved')}
            </p>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(editableOf(settings));
                  setSaveError(null);
                  setFieldErrors({});
                }}
                disabled={saving}
                className="h-9 rounded-lg border border-canvas/25 px-3.5 text-sm font-medium transition-colors hover:bg-canvas/10 disabled:opacity-50"
              >
                {t('escalation.bar.discard')}
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || missingRef || missingRetRef || missingBoardRef}
                className="h-9 rounded-lg bg-canvas px-4 text-sm font-semibold text-ink transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {saving ? t('common:status.saving') : t('levelEditor.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EscalationPanel;
