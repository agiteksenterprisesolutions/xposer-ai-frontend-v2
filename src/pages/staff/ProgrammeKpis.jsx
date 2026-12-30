// src/pages/staff/ProgrammeKpis.jsx
//
// Programme effectiveness KPIs (XPAI-180), one quarter at a time:
// GET /reports/stats/kpis?quarter=2026-Q4[&entity_code=…].
//
// - Seven KPIs, each by its written definition: reports per 100 employees,
//   anonymous ratio, substantiation rate, time to close (median and 90th
//   percentile), "Other / not sure" share (target 10%, flagged above it),
//   mailbox engagement and retaliation reports.
// - Each tile compares with the previous quarter (sent with the response).
// - Drafts, test cases and duplicates never count, and only cases the viewer
//   can open do.
// - Small numbers are hidden with the XPAI-178 rule, and so is a rate that
//   would give one away: such a value reads "Not enough cases".
//
// The KPI keys the page knows get a label, a unit and a definition; any other
// KPI the backend sends is still shown, under its own field name.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import Card from '../../components/ui/Card';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import { Select } from '../../components/ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { intlLocale } from '../../utils/locale';
import useSEO from '../../hooks/useSEO';
import { recentQuarters } from '../../utils/quarters';
import HrStatsCard from '../../components/hr/HrStatsCard';
import { useCan } from '../../hooks/useCan';
import { ACCESS } from '../../utils/permissions';
import { HiddenCount } from '../../components/stats/Hidden';

// The seven KPIs, in the order of their definitions, with how each is shown.
const KNOWN = {
  reports_per_100_employees: 'per100',
  anonymous_ratio: 'percent',
  substantiation_rate: 'percent',
  time_to_close: 'days',
  other_share: 'percent',
  mailbox_engagement: 'percent',
  retaliation_reports: 'count',
};
// Other spellings the backend may use for the same KPI.
const ALIASES = {
  reports_per_100: 'reports_per_100_employees',
  anonymous_share: 'anonymous_ratio',
  anonymous_rate: 'anonymous_ratio',
  other_not_sure_share: 'other_share',
  catch_all_share: 'other_share',
  time_to_close_days: 'time_to_close',
  retaliation: 'retaliation_reports',
};
const META = new Set(['quarter', 'previous_quarter', 'entity_code', 'code', 'entity', 'name', 'entity_name', 'suppressed_below', 'previous', 'kpis', 'entities', 'tenant', 'headcount', 'period']);

const humanise = (key) => {
  const text = String(key).replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** One KPI value, whatever its shape: a number, or { value | rate | median, … }. */
const readKpi = (raw) => {
  if (raw === null || raw === undefined) return { value: null, suppressed: true };
  if (typeof raw === 'number') return { value: raw, suppressed: false };
  if (typeof raw !== 'object') return null;
  const value = raw.value ?? raw.rate ?? raw.ratio ?? raw.median ?? raw.median_days ?? raw.count ?? null;
  return {
    value,
    p90: raw.p90 ?? raw.p90_days ?? raw.percentile_90 ?? null,
    suppressed: Boolean(raw.suppressed) || value === null,
    previous: raw.previous ?? raw.previous_value ?? null,
    target: raw.target ?? null,
    aboveTarget: raw.above_target ?? null,
    numerator: raw.numerator ?? null,
    denominator: raw.denominator ?? null,
  };
};

/** The KPI map of a block: `{ kpis: {…} }`, `{ metrics: {…} }` or the block itself. */
const kpisOf = (block) => {
  const source = block?.kpis || block?.metrics || block || {};
  const out = {};
  Object.entries(source).forEach(([key, raw]) => {
    if (META.has(key)) return;
    const k = ALIASES[key] || key;
    const kpi = readKpi(raw);
    if (kpi) out[k] = kpi;
  });
  return out;
};

const entityName = (row, lang) => {
  const name = row?.entity_name ?? row?.name ?? row?.entity?.name;
  if (name && typeof name === 'object') return name[lang] || name.en || name.ar || row.entity_code;
  return name || row?.entity_code || row?.code || '';
};

/** The response in one shape: { quarter, previousQuarter, below, tenant, previous, entities }. */
const normalise = (data, lang) => {
  const tenantBlock = data?.tenant ?? data?.totals ?? data?.overall ?? data;
  const previousBlock = data?.previous?.tenant ?? data?.previous ?? tenantBlock?.previous ?? null;
  const rows = data?.entities ?? data?.by_entity ?? [];
  return {
    quarter: data?.quarter ?? null,
    previousQuarter: data?.previous_quarter ?? data?.previous?.quarter ?? null,
    below: data?.suppressed_below ?? null,
    tenant: kpisOf(tenantBlock),
    previous: previousBlock ? kpisOf(previousBlock) : {},
    entities: (Array.isArray(rows) ? rows : []).map((row) => ({
      code: row.entity_code ?? row.code ?? row.entity?.code,
      name: entityName(row, lang),
      kpis: kpisOf(row),
    })),
  };
};


const useFormat = () => {
  const { t } = useTranslation('dashboards');
  const locale = intlLocale();
  return useCallback(
    (key, value) => {
      if (value === null || value === undefined) return '—';
      const kind = KNOWN[key] || (/(ratio|rate|share|engagement)/.test(key) ? 'percent' : /(time|days)/.test(key) ? 'days' : 'count');
      if (kind === 'percent') {
        const pct = value <= 1 ? value * 100 : value;
        return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(pct)}%`;
      }
      if (kind === 'days') return t('kpis.days', { count: Number(value), value: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value) });
      if (kind === 'per100') return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
      return new Intl.NumberFormat(locale).format(value);
    },
    [locale, t],
  );
};

const Trend = ({ kpiKey, now, before, format, previousQuarter }) => {
  const { t } = useTranslation('dashboards');
  if (now === null || now === undefined || before === null || before === undefined) {
    return <p className="mt-1 text-xs text-ink-subtle">{t('kpis.noTrend')}</p>;
  }
  const diff = now - before;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  const key = diff > 0 ? 'kpis.trendUp' : diff < 0 ? 'kpis.trendDown' : 'kpis.trendSame';
  return (
    <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {t(key, { value: format(kpiKey, before), quarter: previousQuarter || t('kpis.lastQuarter') })}
    </p>
  );
};

const Tile = ({ kpiKey, kpi, previous, format, previousQuarter }) => {
  const { t } = useTranslation('dashboards');
  const known = kpiKey in KNOWN;
  const label = known ? t(`kpis.name.${kpiKey}`) : humanise(kpiKey);
  const flagged = kpiKey === 'other_share' && kpi.aboveTarget === true;
  const before = kpi.previous ?? previous?.value ?? null;
  return (
    <div className={`rounded-xl border bg-surface p-4 shadow-sm ${flagged ? 'border-danger-line' : 'border-line'}`}>
      <h3 className="text-sm font-medium text-ink-secondary">{label}</h3>
      {kpi.suppressed ? (
        <p className="mt-1 text-lg font-semibold">
          <HiddenCount />
        </p>
      ) : (
        <p className="mt-1 text-3xl font-bold tabular-nums text-ink">
          <bdi>{format(kpiKey, kpi.value)}</bdi>
        </p>
      )}
      {kpiKey === 'time_to_close' && kpi.p90 !== null && !kpi.suppressed && (
        <p className="text-xs text-ink-muted">{t('kpis.p90', { value: format('time_to_close', kpi.p90) })}</p>
      )}
      {flagged && (
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-danger-fg">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('kpis.aboveTarget', { target: format('other_share', kpi.target ?? 0.1) })}
        </p>
      )}
      {!kpi.suppressed && <Trend kpiKey={kpiKey} now={kpi.value} before={before} format={format} previousQuarter={previousQuarter} />}
      {known && <p className="mt-2 border-t border-line-subtle pt-2 text-xs text-ink-muted">{t(`kpis.definition.${kpiKey}`)}</p>}
    </div>
  );
};

const ProgrammeKpis = () => {
  const { t, i18n } = useTranslation('dashboards');
  useSEO({ title: t('kpis.title'), description: t('kpis.intro'), noIndex: true });
  const lang = i18n.resolvedLanguage === 'ar' ? 'ar' : 'en';
  const quarters = useMemo(recentQuarters, []);
  const canHrStats = useCan()(ACCESS.hrStats);
  const [quarter, setQuarter] = useState(quarters[0]);
  const [entityCode, setEntityCode] = useState('');
  const [raw, setRaw] = useState(null);
  const [entityOptions, setEntityOptions] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const format = useFormat();

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    reportsAPI
      .getKpis({ quarter, entityCode })
      .then((data) => {
        if (!live) return;
        setRaw(data);
        // The entity list comes from the all-entities view; keep it while one is picked.
        if (!entityCode) setEntityOptions(normalise(data, lang).entities.filter((e) => e.code));
      })
      .catch((err) => live && setError(describeError(err).summary))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [quarter, entityCode, lang]);

  const view = useMemo(() => (raw ? normalise(raw, lang) : null), [raw, lang]);
  const keys = useMemo(() => {
    if (!view) return [];
    const present = new Set([...Object.keys(view.tenant), ...view.entities.flatMap((e) => Object.keys(e.kpis))]);
    return [...Object.keys(KNOWN).filter((k) => present.has(k)), ...[...present].filter((k) => !(k in KNOWN))];
  }, [view]);
  const entityLabel = entityOptions.find((e) => e.code === entityCode)?.name;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('kpis.title')}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('kpis.intro')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <Select label={t('kpis.quarter')} value={quarter} onChange={(e) => setQuarter(e.target.value)}>
            {quarters.map((q) => (
              <option key={q} value={q}>{q}</option>
            ))}
          </Select>
        </div>
        {entityOptions.length > 0 && (
          <div className="w-64">
            <Select label={t('kpis.entity')} value={entityCode} onChange={(e) => setEntityCode(e.target.value)}>
              <option value="">{t('kpis.allEntities')}</option>
              {entityOptions.map((e) => (
                <option key={e.code} value={e.code}>{e.name}</option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {loading && !view && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      )}

      {view && (
        <section aria-labelledby="kpi-tiles" aria-busy={loading} className="space-y-3">
          <h2 id="kpi-tiles" className="text-lg font-semibold text-ink">
            {entityCode ? t('kpis.forEntity', { name: entityLabel || entityCode, quarter: view.quarter || quarter }) : t('kpis.forTenant', { quarter: view.quarter || quarter })}
          </h2>
          {view.below && <p className="text-xs text-ink-muted">{t('kpis.suppressedNote', { count: Number(view.below) })}</p>}
          {keys.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('kpis.none')}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {keys.map((k) => (
                <Tile
                  key={k}
                  kpiKey={k}
                  kpi={view.tenant[k] || { value: null, suppressed: true }}
                  previous={view.previous[k]}
                  format={format}
                  previousQuarter={view.previousQuarter}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {view && !entityCode && view.entities.length > 0 && (
        <Card>
          <Card.Header>
            <Card.Title>{t('kpis.byEntity')}</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('kpis.byEntityCaption', { quarter: view.quarter || quarter })}</caption>
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th scope="col" className="px-2 py-2 text-start text-xs font-medium">{t('kpis.entity')}</th>
                    {keys.map((k) => (
                      <th key={k} scope="col" className="px-2 py-2 text-end text-xs font-medium">
                        {k in KNOWN ? t(`kpis.name.${k}`) : humanise(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {view.entities.map((row) => (
                    <tr key={row.code || row.name}>
                      <th scope="row" className="px-2 py-2 text-start font-medium text-ink-secondary" dir="auto">{row.name}</th>
                      {keys.map((k) => {
                        const kpi = row.kpis[k];
                        const flagged = k === 'other_share' && kpi?.aboveTarget === true;
                        return (
                          <td key={k} className={`px-2 py-2 text-end tabular-nums ${flagged ? 'font-semibold text-danger-fg' : 'text-ink-secondary'}`}>
                            {!kpi || kpi.suppressed ? (
                              <HiddenCount />
                            ) : (
                              <bdi>
                                {format(k, kpi.value)}
                                {k === 'time_to_close' && kpi.p90 !== null && ` / ${format(k, kpi.p90)}`}
                              </bdi>
                            )}
                            {flagged && (
                              <>
                                <AlertTriangle className="ms-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
                                <span className="sr-only"> {t('kpis.aboveTargetShort')}</span>
                              </>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink-muted">{t('kpis.byEntityNote')}</p>
          </Card.Content>
        </Card>
      )}

      {/* HR detriment checks for the same quarter (XPAI-131): counts only. */}
      {canHrStats && <HrStatsCard quarter={quarter} />}
    </div>
  );
};

export default ProgrammeKpis;
