// src/pages/admin/Retention.jsx
//
// Retention review (XPAI-169, XPAI-203; LEGAL_HOLD.md §2–3,
// RETENTION_REVIEW.md). Every call counts or lists only the cases the caller
// can open. Nothing is ever deleted automatically: the hourly sweep only
// flags expired cases, and a person decides.
//
//   Due      GET /reports/retention/due (retention:review): cases waiting for
//            a decision: anonymise, delete or extend (RetentionDecisionModal).

//   Summary  GET /reports/retention/summary (report:manage): closed, not yet
//            disposed cases per entity: due (waiting for a decision), held (kept
//            past their date by a legal hold), waiting (date not reached),
//            kept forever (retention 0). Tenant-level cases (entity_code
//            null) come last.
//   Held     GET /reports/retention/held (report:manage): the cases behind
//            `held`, oldest retention date first, with who placed the hold and
//            why. Lifting a hold (on the case page) moves the case to Due on
//            the next sweep.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Archive, ClipboardCheck, Gavel } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Table, { TableLoading } from '../../components/ui/Table';
import Tabs from '../../components/ui/Tabs';
import useSEO from '../../hooks/useSEO';
import { reportsAPI } from '../../api';
import { entitiesAPI } from '../../api/entities';
import { localized } from '../../api/jurisdiction';
import { useAuthStore } from '../../store/authStore';
import { casePath } from '../../utils/navigation';
import { errorSummary } from '../../utils/errors';
import { formatWhen } from '../../components/reports/CaseGovernance';
import RetentionDecisionModal from '../../components/reports/RetentionDecisionModal';
import { useCan } from '../../hooks/useCan';
import { PERM } from '../../utils/permissions';

const COUNTS = ['due', 'held', 'waiting', 'kept_forever'];
const day = (value) => (value ? formatWhen(value, { time: false }) : '—');

const Retention = () => {
  const { t } = useTranslation('cases');
  useSEO({ title: t('retention.title'), noIndex: true });
  const orgSlug = useAuthStore((state) => state.user?.organization_slug);

  const can = useCan();
  const canManage = can(PERM.reportManage);
  const canReview = can(PERM.retentionReview);
  const canReadEntities = can(PERM.entityRead);
  const tabs = [...(canReview ? ['due'] : []), ...(canManage ? ['summary', 'held'] : [])];
  const homeTab = tabs[0] || 'summary';

  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabs.includes(searchParams.get('tab')) ? searchParams.get('tab') : homeTab;
  const setTab = (value) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === homeTab) next.delete('tab');
        else next.set('tab', value);
        return next;
      },
      { replace: true },
    );

  const [summary, setSummary] = useState(null);
  const [held, setHeld] = useState(null);
  const [due, setDue] = useState(null);
  const [deciding, setDeciding] = useState(null); // the due case being decided
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [entities, setEntities] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const none = Promise.resolve(null);
      const [s, h, d] = await Promise.all([
        canManage ? reportsAPI.retentionSummary() : none,
        canManage ? reportsAPI.retentionHeld() : none,
        canReview ? reportsAPI.retentionDue() : none,
      ]);
      setSummary(s);
      setHeld(h);
      setDue(d);
    } catch (err) {
      setError(errorSummary(err));
    } finally {
      setLoading(false);
    }
  }, [canManage, canReview]);

  useEffect(() => {
    load();
    // Names for entity codes; without entity:read the codes are shown, and
    // the list isn't asked for at all (it would be refused: XPAI-49).
    if (!canReadEntities) return;
    entitiesAPI
      .list({ includeInactive: true })
      .then(setEntities)
      .catch(() => setEntities([]));
  }, [load, canReadEntities]);

  const entityName = useMemo(() => {
    const names = new Map(entities.map((e) => [e.code, localized(e.name)]));
    return (code) => (code ? names.get(code) || code : t('retention.tenantLevel'));
  }, [entities, t]);

  const decided = (item, action) => {
    setDeciding(null);
    setDue((list) => (list || []).filter((d) => d.id !== item.id));
    toast.success(t(`retention.decide.done.${action}`, { number: item.report_number || item.id }));
    // The counts move too.
    if (canManage) reportsAPI.retentionSummary().then(setSummary).catch(() => {});
  };

  const rows = summary?.entities || [];
  const totals = summary?.totals || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-[-0.02em] text-ink">
          <Archive className="h-6 w-6 text-accent-fg" aria-hidden="true" />
          {t('retention.title')}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('retention.subtitle')}</p>
      </div>

      {error && (
        <Alert variant="error" title={t('retention.loadError')}>
          <span className="block">{error}</span>
          <Button className="mt-3" variant="outline" size="small" onClick={load}>
            {t('common:actions.retry')}
          </Button>
        </Alert>
      )}

      <Tabs value={tab} onChange={setTab}>
        <Tabs.List className="mb-5">
          {canReview && (
            <Tabs.Trigger value="due">
              {t('retention.tabs.due')}
              {due && ` (${due.length})`}
            </Tabs.Trigger>
          )}
          {canManage && <Tabs.Trigger value="summary">{t('retention.tabs.summary')}</Tabs.Trigger>}
          {canManage && (
            <Tabs.Trigger value="held">
              {t('retention.tabs.held')}
              {held && ` (${held.length})`}
            </Tabs.Trigger>
          )}
        </Tabs.List>

        {canReview && (
          <Tabs.Content value="due">
            <p className="mb-4 max-w-3xl text-sm text-ink-muted">{t('retention.dueIntro')}</p>
            <Card padding="none">
              <Table>
                <Table.Header>
                  <Table.Row hover={false}>
                    <Table.Head>{t('retention.cols.case')}</Table.Head>
                    <Table.Head>{t('retention.cols.entity')}</Table.Head>
                    <Table.Head>{t('retention.cols.closed')}</Table.Head>
                    <Table.Head>{t('retention.cols.retainUntil')}</Table.Head>
                    <Table.Head>{t('retention.cols.rule')}</Table.Head>
                    <Table.Head className="text-end">{t('retention.cols.decision')}</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {loading && !due ? (
                    <TableLoading colSpan={6} rows={3} />
                  ) : !due || due.length === 0 ? (
                    <Table.Empty message={t('retention.noneDue')} description={t('retention.noneDueBody')} icon={ClipboardCheck} />
                  ) : (
                    due.map((item) => (
                      <Table.Row key={item.id} hover={false}>
                        <Table.Cell>
                          <Link to={casePath(orgSlug, item.id)} className="font-mono text-sm font-semibold text-link hover:underline">
                            {item.report_number || item.id}
                          </Link>
                        </Table.Cell>
                        <Table.Cell>
                          <span className="text-sm text-ink-secondary" dir="auto">{entityName(item.entity_code)}</span>
                        </Table.Cell>
                        <Table.Cell>
                          <span className="whitespace-nowrap text-sm text-ink-secondary">{day(item.closed_at)}</span>
                        </Table.Cell>
                        <Table.Cell>
                          <span className="block whitespace-nowrap text-sm text-ink-secondary">{day(item.retain_until)}</span>
                          {item.days_past_retention > 0 && (
                            <span className="block text-xs font-medium text-warning-fg">
                              {t('retention.daysPast', { count: item.days_past_retention })}
                            </span>
                          )}
                        </Table.Cell>
                        <Table.Cell>
                          {item.retention_years != null && (
                            <span className="block text-sm text-ink-secondary">{t('retention.keptYears', { count: item.retention_years })}</span>
                          )}
                          {item.pack_code && (
                            <span className="block text-xs text-ink-muted">
                              <span className="font-mono" dir="ltr">{item.pack_code}</span>
                              {item.pack_minimum_years != null && ` · ${t('retention.packMin', { count: item.pack_minimum_years })}`}
                            </span>
                          )}
                          {item.previous_decisions?.length > 0 && (
                            <PreviousDecisions t={t} decisions={item.previous_decisions} />
                          )}
                        </Table.Cell>
                        <Table.Cell className="text-end">
                          <Button
                            size="small"
                            onClick={() => setDeciding(item)}
                            aria-label={t('retention.decideFor', { number: item.report_number || item.id })}
                          >
                            {t('retention.decideButton')}
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    ))
                  )}
                </Table.Body>
              </Table>
            </Card>
            <RetentionDecisionModal item={deciding} onClose={() => setDeciding(null)} onDecided={decided} />
          </Tabs.Content>
        )}

        <Tabs.Content value="summary">
          <Card padding="none">
            <Table>
              <Table.Header>
                <Table.Row hover={false}>
                  <Table.Head>{t('retention.cols.entity')}</Table.Head>
                  {COUNTS.map((key) => (
                    <Table.Head key={key} className="text-end">
                      {t(`retention.counts.${key}`)}
                    </Table.Head>
                  ))}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {loading && !summary ? (
                  <TableLoading colSpan={5} rows={3} />
                ) : rows.length === 0 ? (
                  <Table.Empty message={t('retention.noneClosed')} description={t('retention.noneClosedBody')} icon={Archive} />
                ) : (
                  <>
                    {rows.map((row) => (
                      <Table.Row key={row.entity_code ?? '__tenant'} hover={false}>
                        <Table.Cell>
                          <span className="text-sm font-medium text-ink" dir="auto">{entityName(row.entity_code)}</span>
                          {row.entity_code && entityName(row.entity_code) !== row.entity_code && (
                            <span className="block font-mono text-[11px] text-ink-subtle">{row.entity_code}</span>
                          )}
                        </Table.Cell>
                        {COUNTS.map((key) => (
                          <Table.Cell key={key} className="text-end tabular-nums">
                            {key === 'held' && row.held > 0 ? (
                              <button type="button" onClick={() => setTab('held')} className="text-sm font-semibold text-link hover:underline">
                                {row.held}
                              </button>
                            ) : (
                              <span className={`text-sm ${row[key] ? 'text-ink' : 'text-ink-subtle'}`}>{row[key] ?? 0}</span>
                            )}
                          </Table.Cell>
                        ))}
                      </Table.Row>
                    ))}
                    {rows.length > 1 && (
                      <Table.Row hover={false} className="bg-subtle">
                        <Table.Cell>
                          <span className="text-sm font-semibold text-ink">{t('retention.total')}</span>
                        </Table.Cell>
                        {COUNTS.map((key) => (
                          <Table.Cell key={key} className="text-end text-sm font-semibold tabular-nums text-ink">
                            {totals[key] ?? 0}
                          </Table.Cell>
                        ))}
                      </Table.Row>
                    )}
                  </>
                )}
              </Table.Body>
            </Table>
          </Card>
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
            {COUNTS.map((key) => (
              <div key={key}>
                <dt className="inline font-semibold text-ink-secondary">{t(`retention.counts.${key}`)}: </dt>
                <dd className="inline text-ink-muted">{t(`retention.meaning.${key}`)}</dd>
              </div>
            ))}
          </dl>
          {summary?.as_of && <p className="mt-3 text-xs text-ink-subtle">{t('retention.asOf', { when: formatWhen(summary.as_of) })}</p>}
        </Tabs.Content>

        <Tabs.Content value="held">
          <p className="mb-4 max-w-3xl text-sm text-ink-muted">{t('retention.heldIntro')}</p>
          <Card padding="none">
            <Table>
              <Table.Header>
                <Table.Row hover={false}>
                  <Table.Head>{t('retention.cols.case')}</Table.Head>
                  <Table.Head>{t('retention.cols.entity')}</Table.Head>
                  <Table.Head>{t('retention.cols.closed')}</Table.Head>
                  <Table.Head>{t('retention.cols.retainUntil')}</Table.Head>
                  <Table.Head>{t('retention.cols.hold')}</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {loading && !held ? (
                  <TableLoading colSpan={5} rows={3} />
                ) : !held || held.length === 0 ? (
                  <Table.Empty message={t('retention.noneHeld')} description={t('retention.noneHeldBody')} icon={Gavel} />
                ) : (
                  held.map((item) => (
                    <Table.Row key={item.id} hover={false}>
                      <Table.Cell>
                        <Link to={casePath(orgSlug, item.id)} className="font-mono text-sm font-semibold text-link hover:underline">
                          {item.report_number || item.id}
                        </Link>
                      </Table.Cell>
                      <Table.Cell>
                        <span className="text-sm text-ink-secondary" dir="auto">{entityName(item.entity_code)}</span>
                      </Table.Cell>
                      <Table.Cell>
                        <span className="whitespace-nowrap text-sm text-ink-secondary">{day(item.closed_at)}</span>
                      </Table.Cell>
                      <Table.Cell>
                        <span className="block whitespace-nowrap text-sm text-ink-secondary">{day(item.retain_until)}</span>
                        {item.days_past_retention > 0 && (
                          <span className="block text-xs font-medium text-warning-fg">
                            {t('retention.daysPast', { count: item.days_past_retention })}
                          </span>
                        )}
                      </Table.Cell>
                      <Table.Cell>
                        <span className="block text-sm text-ink-secondary">
                          {item.hold_set_by?.name
                            ? t('records.byOn', { name: item.hold_set_by.name, date: day(item.hold_set_at) })
                            : item.hold_set_at
                              ? t('retention.placedOn', { date: day(item.hold_set_at) })
                              : t('retention.placedUnknown')}
                        </span>
                        <span className="block max-w-sm text-xs text-ink-muted" dir="auto">
                          {item.hold_reason || t('retention.noReason')}
                        </span>
                      </Table.Cell>
                    </Table.Row>
                  ))
                )}
              </Table.Body>
            </Table>
          </Card>
        </Tabs.Content>
      </Tabs>
    </div>
  );
};

/** Earlier extensions of a due case: who, when, until when and why. */
const PreviousDecisions = ({ t, decisions }) => (
  <details className="mt-1 text-xs">
    <summary className="cursor-pointer text-link">{t('retention.previous', { count: decisions.length })}</summary>
    <ul className="mt-1 space-y-1">
      {decisions.map((d, i) => (
        <li key={i} className="text-ink-muted">
          {t('retention.previousLine', {
            name: d.by?.name || t('retention.placedUnknown'),
            date: day(d.at),
            until: day(d.retain_until),
          })}
          {d.reason && (
            <span className="block text-ink-secondary" dir="auto">
              {d.reason}
            </span>
          )}
        </li>
      ))}
    </ul>
  </details>
);

export default Retention;
