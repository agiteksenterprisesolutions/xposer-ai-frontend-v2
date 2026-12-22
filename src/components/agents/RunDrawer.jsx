// src/components/agents/RunDrawer.jsx
//
// One agent run, in a panel that slides in from the right: what each agent
// did and when, the policy passages it relied on, and the outcome.
//
// Citations are rendered according to their verification flags. Those flags
// are the whole point of the feature: an unverified citation reads exactly
// like a real quote, so rendering them unstyled would defeat it.
import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Bot,
  Ban,
  ChevronDown,
  FileText,
  Flag,
  PauseCircle,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  UserCog,
  X,
} from 'lucide-react';
import Badge, { PriorityBadge, StatusBadge } from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import {
  AGENT_LABELS,
  DECISION_LABELS,
  RUN_STATUS,
  STAGE_OUTCOME,
  agentErrorMessage,
  citationVerdict,
  isManualAction,
  isNoRun,
  isNoRunResponse,
  isServiceUnavailable,
  runStatusOf,
  stageLogOf,
  stageOutputOf,
} from '../../utils/agents';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import { agentRunsAPI } from '../../api';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { parseServerDate } from '../../utils/formatters';
import { intlLocale } from '../../utils/locale';
import i18n from '../../i18n';

const tr = (key, options) => i18n.t(key, { ns: 'agents', ...options });

const VERDICT_ICONS = { success: ShieldCheck, warning: ShieldAlert, danger: ShieldX };

const agentLabel = (type) => AGENT_LABELS[type] || (type ? type.charAt(0).toUpperCase() + type.slice(1) : tr('run.agent'));

export const AgentMark = ({ type, manual = false, size = 'md' }) => {
  const Icon = manual ? UserCog : type === 'summarizer' ? ScrollText : Bot;
  const tone = manual
    ? 'bg-warning-soft text-warning-fg'
    : type === 'summarizer'
      ? 'bg-info-soft text-info-fg'
      : 'bg-accent text-on-accent';
  const box = size === 'sm' ? 'h-6 w-6 rounded-full text-[10px]' : 'h-8 w-8 rounded-lg';
  return (
    <span className={`flex shrink-0 items-center justify-center ${box} ${tone}`}>
      {size === 'sm' ? agentLabel(type).charAt(0) : <Icon className="h-4 w-4" />}
    </span>
  );
};

/** "+12s" / "+1m 05s" since the report was submitted. */
const since = (start, value) => {
  const a = parseServerDate(start);
  const b = parseServerDate(value);
  if (!a || !b) return null;
  const seconds = Math.max(0, Math.round((b - a) / 1000));
  if (seconds < 60) return tr('run.sinceSeconds', { s: seconds });
  return tr('run.sinceMinutes', { m: Math.floor(seconds / 60), s: String(seconds % 60).padStart(2, '0') });
};

const formatWhen = (value) => {
  const date = parseServerDate(value);
  return date
    ? date.toLocaleString(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
};

const Citation = ({ citation }) => {
  const { t } = useTranslation('agents');
  const [open, setOpen] = useState(false);
  const verdict = citationVerdict(citation);
  const Icon = VERDICT_ICONS[verdict.variant] || ShieldCheck;
  const box = {
    success: 'border-line-subtle bg-subtle',
    warning: 'border-warning-line bg-warning-soft',
    danger: 'border-danger-line bg-danger-soft',
  }[verdict.variant];

  return (
    <div className={`rounded-xl border p-3 ${box}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={verdict.variant} size="small">
          <Icon className="h-3 w-3" />
          {verdict.label}
        </Badge>
        {citation.source && <span className="min-w-0 truncate text-[11px] text-ink-muted" dir="auto">{citation.source}</span>}
      </div>
      {citation.quote && <p className="mt-2 text-sm italic leading-relaxed text-ink" dir="auto">“{citation.quote}”</p>}
      {verdict.variant !== 'success' && <p className="mt-2 text-[11px] font-medium text-ink-muted">{verdict.note}</p>}
      {(citation.application || citation.requirement || citation.assessment) && (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-link hover:underline"
          >
            {t('run.whyApplies')}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
              {citation.requirement && (
                <p>
                  <span className="font-semibold text-ink">{t('run.policySays')} </span>
                  {citation.requirement}
                </p>
              )}
              {(citation.application || citation.assessment) && (
                <p>
                  <span className="font-semibold text-ink">{t('run.appliesHere')} </span>
                  {citation.application || citation.assessment}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const Step = ({ action, start, last }) => {
  const { t } = useTranslation('agents');
  const manual = isManualAction(action.action);
  const decision = action.decision ? DECISION_LABELS[action.decision] : null;
  const consulted = action.kb_documents?.length
    ? action.kb_documents
    : (action.kb_sources || []).map((filename) => ({ filename }));
  const at = since(start, action.timestamp);

  return (
    <li className="flex gap-3.5">
      <div className="flex w-8 shrink-0 flex-col items-center">
        <AgentMark type={action.agent_type} manual={manual} />
        {!last && <span className="min-h-3 w-0.5 flex-1 bg-line-subtle" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 space-y-2 pb-5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold text-ink">{agentLabel(action.agent_type)}</span>
          {at && <span className="font-mono text-xs text-ink-subtle">{at}</span>}
        </div>
        {manual ? (
          <Badge variant="warning" size="small">
            {t('run.handedToPerson')}
          </Badge>
        ) : (
          action.action && <p className="text-sm leading-relaxed text-ink-secondary" dir="auto">{action.action}</p>
        )}
        {(decision || action.decision || action.priority) && (
          <div className="flex flex-wrap gap-1.5">
            {action.decision &&
              (decision ? (
                <Badge variant={decision.variant} size="small">
                  {decision.label}
                </Badge>
              ) : (
                <Badge size="small">{action.decision}</Badge>
              ))}
            {action.priority && <PriorityBadge priority={action.priority} />}
          </div>
        )}
        {action.note && (
          <p className="rounded-lg border border-line-subtle bg-subtle p-2.5 text-sm leading-relaxed text-ink-secondary" dir="auto">
            {action.note}
          </p>
        )}
        {action.error && (
          <p className="flex items-start gap-1.5 text-sm text-danger-fg">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {action.error}
          </p>
        )}
        {consulted.length > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-ink-muted">
            <BookOpen className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>
              {t('run.consulted', { names: consulted.map((doc) => doc.filename).join(t('listSeparator')) })}
              {consulted[0]?.passages_used ? ` · ${t('run.passages', { count: consulted.reduce((n, d) => n + (d.passages_used || 0), 0) })}` : ''}
            </span>
          </p>
        )}
        {action.policy_citations?.length > 0 && (
          <div className="space-y-2">
            {action.policy_citations.map((citation, index) => (
              <Citation key={`${citation.source}-${index}`} citation={citation} />
            ))}
          </div>
        )}
      </div>
    </li>
  );
};

/** The run's state as a badge: completed, waiting for a person, stopped. */
export const RunStatusBadge = ({ status }) => {
  const info = status ? RUN_STATUS[status] : null;
  if (!info) return null;
  return (
    <Badge variant={info.variant} size="small">
      {info.label}
    </Badge>
  );
};

// A stage_log entry (StageLogEntry in openapi.json). There is no display
// name: the stage key is shown, `summary` being the summarizer, which runs
// before the first stage. `executor_type`, `visit` and the times are absent
// on runs recorded before 02-Dec-2026.
const entryName = (e) => (e.stage === 'summary' ? tr('run.stage.summary') : e.stage || '—');
// The summarizer runs once before the workflow (XPAI-42): it is listed first
// but isn't one of the workflow's stages, so it isn't counted as one.
const isSummaryEntry = (e) => e?.stage === 'summary';
const stageCount = (log) => log.filter((e) => !isSummaryEntry(e)).length;
const entryWhen = (e) => e.finished_at || e.started_at || null;
const entryDecision = (e) => (typeof e.decision === 'string' && e.decision ? e.decision : null);
const isHumanEntry = (e) => e.executor_type === 'human' || (!e.agent && Boolean(e.awaiting_role));

const StageEntry = ({ entry, output, start, last, roleName, stoppedHere }) => {
  const { t } = useTranslation('agents');
  const outcome = STAGE_OUTCOME[entry.outcome];
  const human = isHumanEntry(entry);
  const executor = human ? (entry.awaiting_role ? roleName(entry.awaiting_role) : t('run.stage.aPerson')) : agentLabel(entry.agent);
  const decision = entryDecision(entry);
  const visit = entry.visit ?? null;
  const at = since(start, entryWhen(entry));
  const Icon = entry.outcome === 'paused' ? PauseCircle : entry.outcome === 'skipped' ? Ban : entry.outcome === 'error' || entry.outcome === 'halted' ? AlertCircle : null;

  return (
    <li className="flex gap-3.5">
      <div className="flex w-8 shrink-0 flex-col items-center">
        {human ? <AgentMark manual /> : <AgentMark type={entry.agent} />}
        {!last && <span className="min-h-3 w-0.5 flex-1 bg-line-subtle" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-sm font-semibold text-ink" dir="auto">{entryName(entry)}</p>
          {at && <span className="text-[11px] tabular-nums text-ink-subtle">{at}</span>}
        </div>
        <p className="text-xs text-ink-muted">
          {human ? t('run.stage.byPerson', { role: executor }) : t('run.stage.byAgent', { agent: executor })}
          {visit > 1 && ` · ${t('run.stage.visit', { n: visit })}`}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {outcome ? (
            <Badge variant={outcome.variant} size="small">
              {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
              {outcome.label}
            </Badge>
          ) : (
            entry.outcome && <Badge size="small">{entry.outcome}</Badge>
          )}
          {decision && (
            <Badge variant={DECISION_LABELS[decision]?.variant || 'secondary'} size="small">
              {DECISION_LABELS[decision]?.label || decision}
            </Badge>
          )}
          {stoppedHere && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary">
              <Flag className="h-3 w-3" aria-hidden="true" />
              {t('run.stage.stoppedHere')}
            </span>
          )}
        </div>
        {/* On an error, `detail` is the error text. */}
        {entry.detail && (
          <p className={`mt-1.5 text-sm leading-relaxed ${entry.outcome === 'error' ? 'text-danger-fg' : 'text-ink-secondary'}`} dir="auto">
            {entry.detail}
          </p>
        )}
        {output && (
          <p className="mt-1.5 rounded-lg bg-subtle px-3 py-2 text-xs leading-relaxed text-ink-secondary" dir="auto">
            {output}
          </p>
        )}
      </div>
    </li>
  );
};

/** Where and why the run stopped, under the stage log. */
const StopNote = ({ status, log, roleName, maxVisits }) => {
  const { t } = useTranslation('agents');
  const lastEntry = log[log.length - 1] || {};
  const stage = entryName(lastEntry);
  const tone = {
    completed: 'bg-success-soft text-success-fg',
    awaiting_human: 'bg-warning-soft text-warning-fg',
    halted_visit_budget: 'bg-danger-soft text-danger-fg',
    error: 'bg-danger-soft text-danger-fg',
  }[status];
  if (!tone) return null;
  let text;
  if (status === 'completed') text = t('run.stop.completed', { count: stageCount(log) });
  else if (status === 'awaiting_human') {
    const role = isHumanEntry(lastEntry) && lastEntry.awaiting_role ? roleName(lastEntry.awaiting_role) : null;
    text = role ? t('run.stop.awaitingRole', { stage, role }) : t('run.stop.awaiting', { stage });
  } else if (status === 'halted_visit_budget') {
    text = maxVisits ? t('run.stop.haltedMax', { stage, count: maxVisits }) : t('run.stop.halted', { stage });
  } else text = t('run.stop.error', { stage });
  return <p className={`rounded-xl px-4 py-3 text-sm font-medium ${tone}`}>{text}</p>;
};

/**
 * Passages come straight from the parsed document, so they can carry HTML
 * table markup and Markdown syntax. Shown as plain reading text instead.
 */
const cleanPassage = (text = '') =>
  text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[*-]\s+/gm, '• ')
    .replace(/<\/?u>|\*\*/g, '')
    .replace(/-{3,}/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

const Passages = ({ excerpts }) => {
  const { t } = useTranslation('agents');
  const [open, setOpen] = useState(false);
  if (!excerpts.length) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs font-semibold text-link hover:underline"
      >
        {open ? t('run.hidePassages', { count: excerpts.length }) : t('run.showPassages', { count: excerpts.length })}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ol className="mt-2 space-y-2">
          {excerpts.map((excerpt) => (
            <li key={`${excerpt.chunk_index}-${excerpt.ref}`} className="rounded-lg border border-line-subtle bg-subtle p-2.5">
              <p className="flex justify-between gap-2 text-[11px] text-ink-subtle">
                <span>{t('run.passage', { ref: excerpt.ref })}</span>
                {typeof excerpt.score === 'number' && <span>{t('run.match', { score: excerpt.score.toFixed(2) })}</span>}
              </p>
              <p className="mt-1 line-clamp-4 whitespace-pre-line text-xs leading-relaxed text-ink-secondary" dir="auto">
                {cleanPassage(excerpt.text) || t('run.formattingOnly')}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

const TABS = ['stages', 'timeline', 'policies', 'outcome'];

/**
 * Props:
 *   run      – the row from the list (header shows at once from it)
 *   casePath – link to the report, or null when the viewer can't open reports
 *   onClose
 */
const RunDrawer = ({ run, casePath, onClose }) => {
  const { t } = useTranslation('agents');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // A 404: no run yet, or a case this person can't open. Not a fault.
  const [noRun, setNoRun] = useState(false);
  const [tab, setTab] = useState('timeline');
  const { nameFor } = useOrgRoles();
  const roleName = (code) => (code ? nameFor?.(code) || code : t('run.stage.aPerson'));
  const panelRef = useRef(null);
  // The panel focuses itself below; this keeps Tab inside and returns focus on close.
  useDialogFocus(panelRef, true, { initialFocus: false });
  const reportId = run.report_id;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNoRun(false);
    setDetail(null);
    setTab('timeline');
    agentRunsAPI
      .getRun(reportId, { quiet: true })
      .then((data) => {
        if (cancelled) return;
        if (isNoRunResponse(data)) {
          setNoRun(true);
          return;
        }
        setDetail(data);
        // Open on the stage log when the run has one: it says where it stopped.
        if (stageLogOf(data).length) setTab('stages');
      })
      .catch((err) => {
        if (cancelled) return;
        if (isNoRun(err)) setNoRun(true);
        // 404: not found or not yours (never a hint that it exists). 503: the agent service is down.
        else if (err?.response?.status === 404) setError(t('run.notFound'));
        else if (isServiceUnavailable(err)) setError(t('run.serviceDown'));
        else setError(agentErrorMessage(err, t('run.loadFailed')));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const actions = useMemo(() => detail?.actions || [], [detail]);
  const log = useMemo(() => stageLogOf(detail), [detail]);
  const status = runStatusOf(detail) || runStatusOf(run);
  const maxVisits = detail?.workflow?.max_stage_visits ?? detail?.max_stage_visits ?? null;
  const tabs = TABS.filter((value) => value !== 'stages' || log.length > 0);
  const start = run.submitted_at || run.timestamp || detail?.timestamp;
  const kb = detail?.knowledge_base;
  const documents = kb?.documents || [];
  const excerptsByDoc = useMemo(() => {
    const map = new Map();
    actions.forEach((action) =>
      (action.kb_excerpts || []).forEach((excerpt) => {
        const key = excerpt.document_id || excerpt.filename;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(excerpt);
      }),
    );
    return map;
  }, [actions]);
  const lastAt = actions.length ? actions[actions.length - 1].timestamp : null;
  const took = since(start, lastAt)?.slice(1);
  const decision = run.decision ? DECISION_LABELS[run.decision] : null;
  const citations = kb?.citation_count ?? actions.reduce((n, a) => n + (a.policy_citations?.length || 0), 0);
  const unverified = kb?.unverified_citation_count ?? 0;

  return (
    <div className="fixed inset-0 z-120" role="dialog" aria-modal="true" aria-label={t('run.dialogLabel', { number: run.report_number })}>
      <button type="button" aria-label={t('common:actions.close')} onClick={onClose} className="absolute inset-0 bg-ink/30 animate-fade-in" />
      <aside
        ref={panelRef}
        tabIndex={-1}
        className="absolute inset-y-0 end-0 flex w-full max-w-xl flex-col bg-surface shadow-2xl outline-none animate-slide-in-right rtl:animate-fade-in"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line-subtle px-5 py-5 sm:px-6">
          <div className="min-w-0 space-y-1.5">
            <p className="font-mono text-xs text-ink-subtle">#{run.report_number}</p>
            <h2 className="text-lg font-bold leading-snug text-ink" dir="auto">{run.title || t('run.untitled')}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <RunStatusBadge status={status} />
              {run.report_status && <StatusBadge status={run.report_status} />}
              {(run.report_priority || run.priority) && <PriorityBadge priority={run.report_priority || run.priority} />}
              <span className="text-xs text-ink-subtle">{t('run.submitted', { when: formatWhen(start) })}</span>
            </div>
            {casePath && (
              <Link to={casePath} className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:underline">
                {t('run.openCase')}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common:actions.close')}
            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-hover hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex gap-1 border-b border-line-subtle px-5 sm:px-6" role="tablist">
          {tabs.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`whitespace-nowrap border-b-2 px-2.5 py-3 text-sm transition-colors ${
                tab === value ? 'border-accent font-semibold text-accent-fg' : 'border-transparent font-medium text-ink-muted hover:text-ink'
              }`}
            >
              {t(`run.tabs.${value}`)}
              {value === 'policies' && documents.length > 0 && ` (${documents.length})`}
              {value === 'stages' && ` (${stageCount(log)})`}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {loading && (
            <ol aria-busy="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="flex gap-3.5">
                  <div className="flex w-8 shrink-0 flex-col items-center">
                    <Skeleton.Icon size="h-8 w-8" />
                    {i < 2 && <span className="min-h-3 w-0.5 flex-1 bg-line-subtle" aria-hidden="true" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2 pb-5">
                    <div className="flex items-center justify-between gap-3">
                      <Skeleton.Text className="w-24" />
                      <Skeleton.Text size="xs" className="w-12" />
                    </div>
                    <Skeleton.Lines lines={2} />
                    <div className="flex gap-1.5">
                      <Skeleton.Badge className="w-16" />
                      <Skeleton.Badge className="w-20" />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {!loading && error && (
            <p className="rounded-xl border border-danger-line bg-danger-soft p-3 text-sm text-danger-fg">{error}</p>
          )}

          {!loading && noRun && (
            <div className="py-10 text-center">
              <Bot className="mx-auto h-8 w-8 text-ink-subtle" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-ink">{t('run.noRun')}</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">{t('run.noRunBody')}</p>
            </div>
          )}

          {!loading && !error && !noRun && tab === 'stages' && (
            <div className="space-y-2">
              {detail?.workflow?.name && (
                <p className="text-xs text-ink-subtle">
                  {t('run.stage.workflow', { name: detail.workflow.name, version: detail.workflow.version ?? '—' })}
                </p>
              )}
              <ol>
                {log.map((entry, index) => (
                  <StageEntry
                    key={`${entry.stage}-${index}`}
                    entry={entry}
                    // outputs are per stage, so shown on that stage's last visit only.
                    output={log.findLastIndex((e) => e.stage === entry.stage) === index ? stageOutputOf(detail, entry.stage) : null}
                    start={start}
                    last={index === log.length - 1}
                    roleName={roleName}
                    stoppedHere={index === log.length - 1 && status && status !== 'completed'}
                  />
                ))}
              </ol>
              <StopNote status={status} log={log} roleName={roleName} maxVisits={maxVisits} />
            </div>
          )}

          {!loading && !error && !noRun && tab === 'timeline' && (
            <>
              {actions.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-muted">{t('run.noSteps')}</p>
              ) : (
                <ol>
                  {actions.map((action, index) => (
                    <Step key={`${action.agent_type}-${index}`} action={action} start={start} last={index === actions.length - 1} />
                  ))}
                </ol>
              )}
              {detail?.final_output && (
                <div className="mt-1 rounded-xl bg-subtle p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">{t('run.tabs.outcome')}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink" dir="auto">{detail.final_output}</p>
                </div>
              )}
            </>
          )}

          {!loading && !error && !noRun && tab === 'policies' && (
            <div className="space-y-4">
              <div
                className={`flex items-center gap-3 rounded-xl px-4 py-3 ${
                  unverified > 0 ? 'bg-danger-soft text-danger-fg' : 'bg-success-soft text-success-fg'
                }`}
              >
                {unverified > 0 ? <ShieldX className="h-5 w-5 shrink-0" /> : <ShieldCheck className="h-5 w-5 shrink-0" />}
                <p className="text-sm font-semibold">
                  {t('run.citations', { count: citations })}
                  {unverified > 0
                    ? ` · ${t('run.unverified', { count: unverified })}`
                    : citations > 0
                      ? t('run.allVerified')
                      : ''}
                </p>
              </div>
              {documents.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">{t('run.noDocuments')}</p>
              ) : (
                <ul className="space-y-3">
                  {documents.map((doc) => (
                    <li key={doc.document_id || doc.filename} className="space-y-2 rounded-xl border border-line-subtle p-3.5">
                      <div className="flex items-start gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-ink-muted">
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-ink" dir="auto">{doc.filename}</p>
                          <p className="text-xs text-ink-subtle">
                            {t('run.readBy', { names: (doc.read_by || []).map(agentLabel).join(t('listSeparator')) || '—' })}
                            {doc.passages_used ? ` · ${t('run.passages', { count: doc.passages_used })}` : ''}
                          </p>
                        </div>
                      </div>
                      <Passages excerpts={excerptsByDoc.get(doc.document_id || doc.filename) || []} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {!loading && !error && !noRun && tab === 'outcome' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-ink p-4 text-canvas">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] opacity-60">{t('run.tabs.outcome')}</p>
                <p className="mt-1.5 text-sm leading-relaxed" dir="auto">{detail?.final_output || t('run.noOutcome')}</p>
              </div>
              <dl className="grid grid-cols-2 gap-3">
                {[
                  [t('run.decision'), decision ? decision.label : run.decision || '—'],
                  [t('run.priority'), run.priority ? t(`common:priority.${run.priority}`, { defaultValue: run.priority }) : '—'],
                  [t('run.agents'), actions.length || '—'],
                  [t('run.took'), took || '—'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-subtle px-3.5 py-3">
                    <dt className="text-xs text-ink-subtle">{label}</dt>
                    <dd className="mt-0.5 text-sm font-semibold capitalize text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

export default RunDrawer;
