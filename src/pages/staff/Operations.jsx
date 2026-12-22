// src/pages/staff/Operations.jsx
//
// The operational dashboard (XPAI-175): the open cases (pending or in
// progress) right now, by deadline risk, status, confidentiality tier, age,
// category, entity and channel. GET /reports/stats/operational.
//
// Only cases the viewer can open are counted, by the same rule as the case
// list. Every number is a link: each group item carries the GET /reports
// query that lists exactly its cases, opened on All reports.
//
// Filters (entity, category, filing dates, only my cases) live in the
// address, so a filtered view survives a refresh or a shared link.
//
// Bars are drawn in HTML rather than a chart library: each one is a link with
// its label and count written out, so it works by keyboard and screen reader
// and never relies on colour. One hue for magnitude; deadline risk uses the
// status colours, always beside its label.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlarmClock, AlertOctagon, FolderOpen, RefreshCw } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import { reportsAPI } from '../../api/reports';
import { entitiesAPI } from '../../api/entities';
import { useReportTypeNames } from '../../hooks/useReportTypeNames';
import { useAuthStore } from '../../store/authStore';
import { pickLang } from '../../hooks/usePortal';
import { describeError } from '../../utils/errors';
import { staffPath } from '../../utils/navigation';
import { listSearchFor, opsValueLabel } from '../../utils/operational';
import useSEO from '../../hooks/useSEO';
import { useCan } from '../../hooks/useCan';
import { PERM } from '../../utils/permissions';

const FILTERS = ['entity_code', 'report_type_id', 'start_date', 'end_date', 'mine'];
// Outcome groups (XPAI-166) → their label group in cases.outcome.
const OUTCOME_GROUPS = { outcome: 'values', root_cause: 'rootCause', action_type: 'actionType', action_status: 'actionStatus' };

// Deadline risk wears the status colours (with its label, never alone).
const RISK_BAR = { breached: 'bg-danger-solid', due_soon: 'bg-warning-solid', on_track: 'bg-success-solid', no_deadline: 'bg-ink-subtle' };

const fieldClass =
  'h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-line-accent focus:outline-none focus:ring-2 focus:ring-accent-ring';

const Operations = () => {
  const { t } = useTranslation('cases');
  const can = useCan();
  useSEO({ title: t('ops.title'), description: t('ops.intro'), noIndex: true });
  const orgSlug = useAuthStore((s) => s.user?.organization_slug);
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(FILTERS.map((k) => [k, searchParams.get(k) || ''])), [searchParams]);
  const filterKey = FILTERS.map((k) => filters[k]).join('|');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [entities, setEntities] = useState([]);
  const { types } = useReportTypeNames();

  // Without entity:read there is no entity filter, and no request (XPAI-49).
  const canReadEntities = can(PERM.entityRead);
  useEffect(() => {
    if (!canReadEntities) return;
    entitiesAPI
      .list()
      .then((list) => setEntities(Array.isArray(list) ? list : []))
      .catch(() => setEntities([]));
  }, [canReadEntities]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const params = {};
    FILTERS.forEach((k) => {
      if (!filters[k]) return;
      params[k] = k === 'mine' ? true : filters[k];
    });
    reportsAPI
      .getOperationalStats(params)
      .then(setData)
      .catch((err) => {
        setData(null);
        setError(describeError(err).summary);
      })
      .finally(() => setLoading(false));
    // filterKey stands for `filters`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);
  useEffect(load, [load]);

  const setFilter = (key, value) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, String(value));
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const anyFilter = FILTERS.some((k) => filters[k]);
  const listPath = staffPath(orgSlug, 'reports');
  const entityNameOf = (code) => pickLang(entities.find((e) => e.code === code)?.name) || '';
  // Where one group item leads: All reports with its query (plus names for the chips).
  const hrefFor = (query, field = null, item = null) => {
    const extra = {};
    const code = query?.entity_code;
    if (code && code !== '__none__') extra.entity = field === 'entity_code' && item ? labelOf(field, item) : entityNameOf(code);
    return `${listPath}?${listSearchFor(query, extra)}`;
  };
  const labelOf = (field, item) => {
    if (OUTCOME_GROUPS[field]) return t(`outcome.${OUTCOME_GROUPS[field]}.${item.key}`, { defaultValue: pickLang(item.label) || item.key });
    if (field === 'entity_code' && item.key === '__none__') return opsValueLabel(field, item.key);
    if (field === 'entity_code' || field === 'report_type_id') return pickLang(item.label) || item.key;
    return opsValueLabel(field, item.key, pickLang(item.label));
  };

  const risk = Object.fromEntries((data?.by_sla_risk || []).map((i) => [i.key, i]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('ops.title')}</h1>
          <p className="mt-1 text-sm text-ink-muted">{t('ops.intro')}</p>
        </div>
        <Button variant="ghost" size="small" startIcon={RefreshCw} onClick={load} isLoading={loading}>
          {t('ops.refresh')}
        </Button>
      </div>

      {/* Filters: one row above the charts. */}
      <div role="group" aria-label={t('ops.filters')} className="flex flex-wrap items-end gap-3">
        {entities.length > 0 && (
          <label className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
            {t('ops.filter.entity')}
            <select className={fieldClass} value={filters.entity_code} onChange={(e) => setFilter('entity_code', e.target.value)}>
              <option value="">{t('ops.filter.allEntities')}</option>
              <option value="__none__">{t('ops.noEntity')}</option>
              {entities.map((e) => (
                <option key={e.code} value={e.code}>
                  {pickLang(e.name) || e.code}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
          {t('ops.filter.category')}
          <select className={`${fieldClass} max-w-64`} value={filters.report_type_id} onChange={(e) => setFilter('report_type_id', e.target.value)}>
            <option value="">{t('ops.filter.allCategories')}</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
          {t('ops.filter.from')}
          <input type="date" className={fieldClass} value={filters.start_date} max={filters.end_date || undefined} onChange={(e) => setFilter('start_date', e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
          {t('ops.filter.to')}
          <input type="date" className={fieldClass} value={filters.end_date} min={filters.start_date || undefined} onChange={(e) => setFilter('end_date', e.target.value)} />
        </label>
        <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink has-[:checked]:border-line-accent has-[:checked]:bg-accent-soft">
          <input
            type="checkbox"
            checked={filters.mine === 'true'}
            onChange={(e) => setFilter('mine', e.target.checked ? 'true' : '')}
            className="h-4 w-4 accent-[var(--xp-accent)]"
          />
          {t('ops.filter.mine')}
        </label>
        {anyFilter && (
          <Button variant="ghost" size="small" onClick={() => setSearchParams({}, { replace: true })}>
            {t('list.clearAll')}
          </Button>
        )}
      </div>

      {error && (
        <Alert variant="error" title={t('ops.loadFailed')}>
          <p>{error}</p>
          <Button variant="secondary" size="small" className="mt-2" onClick={load}>
            {t('common:actions.retry')}
          </Button>
        </Alert>
      )}

      {/* Headline numbers */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi
          loading={loading && !data}
          icon={FolderOpen}
          label={t('ops.kpi.open')}
          value={data?.total_open}
          to={data ? hrefFor(data.query) : null}
        />
        <Kpi
          loading={loading && !data}
          icon={AlarmClock}
          tone="warning"
          label={t('ops.kpi.dueSoon')}
          value={risk.due_soon?.count}
          to={risk.due_soon ? hrefFor(risk.due_soon.query) : null}
        />
        <Kpi
          loading={loading && !data}
          icon={AlertOctagon}
          tone="danger"
          label={t('ops.kpi.breached')}
          value={risk.breached?.count}
          to={risk.breached ? hrefFor(risk.breached.query) : null}
        />
      </div>

      {(data || loading) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <GroupCard title={t('ops.group.sla_risk')} loading={!data}>
            <BarList items={data?.by_sla_risk} field="sla_risk" labelOf={labelOf} hrefFor={hrefFor} barClass={(i) => RISK_BAR[i.key] || 'bg-accent'} />
          </GroupCard>
          <GroupCard title={t('ops.group.age')} loading={!data}>
            <Histogram items={data?.by_age} labelOf={labelOf} hrefFor={hrefFor} />
          </GroupCard>
          <GroupCard title={t('ops.group.status')} loading={!data}>
            <BarList items={data?.by_status} field="status" labelOf={labelOf} hrefFor={hrefFor} />
          </GroupCard>
          <GroupCard title={t('ops.group.tier')} loading={!data}>
            <BarList items={data?.by_tier} field="tier" labelOf={labelOf} hrefFor={hrefFor} />
          </GroupCard>
          <GroupCard title={t('ops.group.category')} loading={!data}>
            <BarList items={data?.by_category} field="report_type_id" labelOf={labelOf} hrefFor={hrefFor} hideZero limit={8} />
          </GroupCard>
          <GroupCard title={t('ops.group.entity')} loading={!data}>
            <BarList items={data?.by_entity} field="entity_code" labelOf={labelOf} hrefFor={hrefFor} hideZero limit={8} />
          </GroupCard>
          <GroupCard title={t('ops.group.channel')} loading={!data}>
            <BarList items={data?.by_channel} field="channel" labelOf={labelOf} hrefFor={hrefFor} />
          </GroupCard>
        </div>
      )}

      <OutcomesSection labelOf={labelOf} />
    </div>
  );
};

const TONE = {
  default: 'text-accent-fg',
  warning: 'text-warning-fg',
  danger: 'text-danger-fg',
};

/**
 * A count the backend hides because it's small enough to point at someone
 * (XPAI-178): `count: null` with `suppressed: true`. Zero is never hidden.
 */
const isHidden = (item) => Boolean(item) && (item.count === null || item.count === undefined) && item.suppressed !== false;

/** "<5" on screen, "fewer than 5" to a screen reader. */
const HiddenCount = ({ below }) => {
  const { t } = useTranslation('cases');
  const n = Number(below) || 5;
  return (
    <span title={t('ops.fewerThan', { count: n })}>
      <span aria-hidden="true">
        <bdi>{`<${n}`}</bdi>
      </span>
      <span className="sr-only">{t('ops.fewerThan', { count: n })}</span>
    </span>
  );
};

/**
 * Outcomes of investigations (XPAI-166): totals over every case the viewer
 * can open (not only open ones, and not filtered above); test cases never
 * count. GET /reports/stats/outcomes has no per-group lists, so no links.
 * Small counts, and any total that would give one away, come back hidden
 * (XPAI-178) and read "fewer than N" (`suppressed_below`).
 */
const OutcomesSection = ({ labelOf }) => {
  const { t } = useTranslation('cases');
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    reportsAPI.getOutcomeStats().then(setStats).catch(() => setFailed(true));
  }, []);
  if (failed) return null;
  const noLinks = () => '';
  const below = stats?.suppressed_below ?? null;
  const fewer = t('ops.fewerThan', { count: Number(below) || 5 });
  return (
    <section aria-labelledby="ops-outcomes" className="space-y-4">
      <div>
        <h2 id="ops-outcomes" className="text-lg font-semibold text-ink">{t('ops.outcomes.title')}</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {!stats
            ? t('ops.outcomes.loading')
            : stats.total_cases === null || stats.cases_with_outcome === null
              ? t('ops.outcomes.introHidden')
              : t('ops.outcomes.intro', { with: stats.cases_with_outcome, total: stats.total_cases })}
          {below && <> {t('ops.outcomes.suppressedNote', { count: Number(below) })}</>}
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <GroupCard title={t('ops.outcomes.byOutcome')} loading={!stats}>
          <BarList items={stats?.by_outcome} suppressedBelow={below} field="outcome" labelOf={labelOf} hrefFor={noLinks} />
        </GroupCard>
        <GroupCard title={t('ops.outcomes.byRootCause')} loading={!stats}>
          <BarList items={stats?.by_root_cause} suppressedBelow={below} field="root_cause" labelOf={labelOf} hrefFor={noLinks} />
        </GroupCard>
        <GroupCard
          title={
            stats && stats.total_actions === null
              ? t('ops.outcomes.actionsByTypeHidden', { fewer })
              : t('ops.outcomes.actionsByType', { count: stats?.total_actions ?? 0 })
          }
          loading={!stats}
        >
          <BarList items={stats?.actions_by_type} suppressedBelow={below} field="action_type" labelOf={labelOf} hrefFor={noLinks} />
        </GroupCard>
        <GroupCard title={t('ops.outcomes.actionsByStatus')} loading={!stats}>
          <BarList items={stats?.actions_by_status} suppressedBelow={below} field="action_status" labelOf={labelOf} hrefFor={noLinks} />
        </GroupCard>
        <GroupCard title={t('ops.outcomes.feedback')} loading={!stats}>
          <BarList
            items={stats ? [
              { key: 'sent', label: t('ops.outcomes.feedbackSent'), count: stats.feedback ? stats.feedback.sent : 0 },
              { key: 'unreachable', label: t('ops.outcomes.feedbackUnreachable'), count: stats.feedback ? stats.feedback.unreachable : 0 },
            ] : null}
            suppressedBelow={below}
            field="feedback"
            labelOf={(_, item) => item.label}
            hrefFor={noLinks}
          />
        </GroupCard>
      </div>
    </section>
  );
};

/** A headline number that opens its cases. */
const Kpi = ({ icon: Icon, label, value, to, tone = 'default', loading }) => {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm font-medium text-ink-secondary">
        <Icon className={`h-4 w-4 ${TONE[tone]}`} aria-hidden="true" />
        {label}
      </span>
      {loading ? (
        <Skeleton.Text className="mt-2 h-8 w-16" />
      ) : (
        <span className="mt-1 block text-3xl font-bold tabular-nums text-ink">{value ?? '—'}</span>
      )}
    </>
  );
  const box = 'block rounded-xl border border-line bg-surface p-4 shadow-sm';
  return to ? (
    <Link to={to} className={`${box} transition-colors hover:border-line-accent hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
};

const GroupCard = ({ title, loading, children }) => (
  <Card>
    <Card.Header>
      <h2 className="text-base font-semibold tracking-[-0.01em] text-ink sm:text-lg">{title}</h2>
    </Card.Header>
    <Card.Content>
      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton.Text key={i} className="h-6 w-full" />
          ))}
        </div>
      ) : (
        children
      )}
    </Card.Content>
  </Card>
);

/** Horizontal bars, one link per value, label and count written out. */
const BarList = ({ items, field, labelOf, hrefFor, barClass = () => 'bg-accent', hideZero = false, limit = null, suppressedBelow = null }) => {
  const { t } = useTranslation('cases');
  const [expanded, setExpanded] = useState(false);
  const rows = (items || []).filter((i) => !hideZero || i.count > 0 || isHidden(i));
  if (!rows.length) return <p className="text-sm text-ink-muted">{t('ops.none')}</p>;
  const max = Math.max(1, ...rows.map((i) => i.count));
  // Long lists (categories, entities) show the largest first, the rest on request.
  const shown = limit && !expanded ? rows.slice(0, limit) : rows;
  return (
    <>
    <ul className="space-y-1">
      {shown.map((item) => {
        const label = labelOf(field, item);
        const inner = (
          <>
            <span className="w-44 shrink-0 truncate text-sm text-ink-secondary" dir="auto" title={label}>
              {label}
            </span>
            <span className="relative h-3 min-w-0 flex-1 rounded-full bg-subtle" aria-hidden="true">
              {item.count > 0 && (
                <span
                  className={`absolute inset-y-0 start-0 rounded-full ${barClass(item)}`}
                  style={{ width: `${Math.max(2, (item.count / max) * 100)}%` }}
                />
              )}
            </span>
            {isHidden(item) ? (
              <span className="w-10 shrink-0 text-end text-sm font-semibold tabular-nums text-ink-muted">
                <HiddenCount below={suppressedBelow} />
              </span>
            ) : (
              <span className={`w-10 shrink-0 text-end text-sm font-semibold tabular-nums ${item.count ? 'text-ink' : 'text-ink-subtle'}`}>{item.count}</span>
            )}
          </>
        );
        return (
          <li key={item.key}>
            {item.count > 0 && item.query ? (
              <Link
                to={hrefFor(item.query, field, item)}
                aria-label={t('ops.barAria', { label, count: item.count })}
                className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus"
              >
                {inner}
              </Link>
            ) : (
              <div className="flex items-center gap-3 px-2 py-1.5">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
    {limit && rows.length > limit && (
      <Button variant="ghost" size="small" className="mt-2" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
        {expanded ? t('ops.showFewer') : t('ops.showAll', { count: rows.length })}
      </Button>
    )}
    </>
  );
};

/** Age: vertical columns in age order, each a link to its cases. */
const Histogram = ({ items, labelOf, hrefFor }) => {
  const { t } = useTranslation('cases');
  const rows = items || [];
  if (!rows.length) return <p className="text-sm text-ink-muted">{t('ops.none')}</p>;
  const max = Math.max(1, ...rows.map((i) => i.count));
  return (
    <ul className="grid h-48 grid-cols-4 items-end gap-3">
      {rows.map((item) => {
        const label = labelOf('age', item);
        const column = (
          <>
            <span className={`text-sm font-semibold tabular-nums ${item.count ? 'text-ink' : 'text-ink-subtle'}`}>{item.count}</span>
            <span className="flex w-full flex-1 items-end" aria-hidden="true">
              <span
                className={`w-full rounded-t-md ${item.count ? 'bg-accent' : 'bg-subtle'}`}
                style={{ height: `${item.count ? Math.max(4, (item.count / max) * 100) : 2}%` }}
              />
            </span>
            <span className="text-xs text-ink-muted">{label}</span>
          </>
        );
        const box = 'flex h-full flex-col items-center gap-1 rounded-lg px-1 pb-1';
        return (
          <li key={item.key} className="h-full">
            {item.count > 0 ? (
              <Link
                to={hrefFor(item.query, 'age', item)}
                aria-label={t('ops.barAria', { label, count: item.count })}
                className={`${box} hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus`}
              >
                {column}
              </Link>
            ) : (
              <div className={box}>{column}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default Operations;
