// src/pages/staff/SlaHistory.jsx
//
// Historical SLA report (XPAI-176): for cases received in a quarter or date
// range, per category and entity, how many met, breached or still await each
// deadline (acknowledge, triage), and how many were escalated. Figures come
// from records that are never edited, so a past period doesn't change. The
// tenant admin can freeze an ended period as the official record; anyone who
// reads all cases then gets the frozen figures for exactly that period.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { AlertTriangle, Copy, Lock, Snowflake } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import Modal from '../../components/ui/Modal';
import Input, { Select } from '../../components/ui/Input';
import { slaHistoryAPI } from '../../api/slaHistory';
import { localized } from '../../api/jurisdiction';
import { useCan } from '../../hooks/useCan';
import { PERM } from '../../utils/permissions';
import { dayToDate, periodDays, recentQuarters } from '../../utils/quarters';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { describeError } from '../../utils/errors';
import useSEO from '../../hooks/useSEO';

const CUSTOM = 'custom';
// Every case falls in one of these per step, so they add up to Received.
const STATES = ['met', 'breached', 'open', 'not_set'];
const codeOf = (err) => err?.response?.data?.detail?.code || err?.response?.data?.code;
const messageOf = (err) => err?.response?.data?.detail?.message || describeError(err).summary;
// "Dec 01, 2026 to Dec 20, 2026": the days the period covers, never moved by
// the browser's timezone (the end is exclusive; XPAI-176).
const rangeLabel = (t, period) => {
  const { first, last } = periodDays(period);
  return t('slaHistory.range', { from: formatDate(dayToDate(first)), to: formatDate(dayToDate(last)) });
};

const SlaHistory = () => {
  const { t } = useTranslation('dashboards');
  useSEO({ title: t('slaHistory.title') });
  const can = useCan();
  const canFreeze = can(PERM.tenantManage);
  const readsAll = can(PERM.reportReadAll);
  const quarters = useMemo(recentQuarters, []);
  const [choice, setChoice] = useState(quarters[1] || quarters[0]);
  const [dates, setDates] = useState({ start: '', end: '' });
  const [period, setPeriod] = useState({ quarter: quarters[1] || quarters[0] });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [frozenList, setFrozenList] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const [freezing, setFreezing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await slaHistoryAPI.get(period));
    } catch (err) {
      setData(null);
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const loadFrozen = useCallback(() => {
    if (!readsAll) return;
    slaHistoryAPI.frozen().then(setFrozenList).catch(() => setFrozenList([]));
  }, [readsAll]);
  useEffect(() => {
    loadFrozen();
  }, [loadFrozen]);

  const pick = (value) => {
    setChoice(value);
    if (value !== CUSTOM) setPeriod({ quarter: value });
  };
  const applyDates = (e) => {
    e.preventDefault();
    if (dates.start && dates.end) setPeriod({ start: dates.start, end: dates.end });
  };

  const periodLabel = data
    ? data.quarter || rangeLabel(t, data)
    : period.quarter || '';
  const ended = data?.end ? new Date(data.end) <= new Date() : false;

  const freeze = async () => {
    setFreezing(true);
    try {
      const report = await slaHistoryAPI.freeze(period);
      setData(report);
      toast.success(t('slaHistory.freeze.done', { period: periodLabel }));
      loadFrozen();
    } catch (err) {
      const code = codeOf(err);
      toast.error(code === 'period_not_over' || code === 'already_frozen' ? t(`slaHistory.freeze.errors.${code}`) : messageOf(err));
      if (code === 'already_frozen') load();
    } finally {
      setFreezing(false);
      setConfirming(false);
    }
  };

  const below = data?.suppressed_below ?? 5;
  const n = (value) =>
    value == null ? (
      // A hidden count may be any size (the server also hides counts that
      // could be worked out from the rest of the row), so never "fewer than".
      <span className="text-ink-muted" title={t('slaHistory.hiddenTitle')}>{t('slaHistory.hidden')}</span>
    ) : (
      value
    );
  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(data.frozen.sha256);
      toast.success(t('slaHistory.frozen.copied'));
    } catch {
      toast.error(t('slaHistory.frozen.copyFailed'));
    }
  };

  const cells = (row) => (
    <>
      <td className="px-3 py-2 text-end tabular-nums">{n(row.received)}</td>
      {['acknowledge', 'triage'].map((clock) =>
        STATES.map((state) => (
          <td
            key={`${clock}-${state}`}
            className={`px-3 py-2 text-end tabular-nums ${state === 'met' ? 'border-s border-line-subtle' : ''} ${state === 'breached' && row[clock]?.[state] ? 'font-semibold text-danger-fg' : ''}`}
          >
            {n(row[clock]?.[state])}
          </td>
        )),
      )}
      <td className="border-s border-line-subtle px-3 py-2 text-end tabular-nums">{n(row.escalated)}</td>
    </>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('slaHistory.title')}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('slaHistory.intro')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48">
          <Select label={t('slaHistory.period')} value={choice} onChange={(e) => pick(e.target.value)}>
            {quarters.map((q) => (
              <option key={q} value={q}>{q}</option>
            ))}
            <option value={CUSTOM}>{t('slaHistory.custom')}</option>
          </Select>
        </div>
        {choice === CUSTOM && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={applyDates}>
            <div className="w-44">
              <Input type="date" label={t('slaHistory.from')} value={dates.start} onChange={(e) => setDates((d) => ({ ...d, start: e.target.value }))} required />
            </div>
            <div className="w-44">
              <Input type="date" label={t('slaHistory.to')} value={dates.end} onChange={(e) => setDates((d) => ({ ...d, end: e.target.value }))} required />
            </div>
            <Button type="submit" variant="secondary" disabled={!dates.start || !dates.end}>{t('slaHistory.show')}</Button>
          </form>
        )}
        {canFreeze && data && !data.frozen && (
          <div className="ms-auto">
            <Button
              variant="secondary"
              startIcon={Snowflake}
              onClick={() => setConfirming(true)}
              disabled={!ended}
              title={ended ? undefined : t('slaHistory.freeze.notOver')}
            >
              {t('slaHistory.freeze.button')}
            </Button>
            {!ended && <p className="mt-1 text-xs text-ink-muted">{t('slaHistory.freeze.notOver')}</p>}
          </div>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {data?.frozen && (
        <Alert variant={data.frozen.hash_ok === false ? 'error' : 'info'} title={t('slaHistory.frozen.title', { date: formatDate(data.frozen.frozen_at), name: data.frozen.frozen_by?.name || t('slaHistory.frozen.someone') })}>
          {data.frozen.hash_ok === false && (
            <p className="mb-2 flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {t('slaHistory.frozen.mismatch')}
            </p>
          )}
          <p className="flex flex-wrap items-center gap-2 text-xs">
            <span>{t('slaHistory.frozen.fingerprint')}</span>
            <code className="break-all rounded bg-surface px-1.5 py-0.5 font-mono" dir="ltr">{data.frozen.sha256}</code>
            <Button variant="ghost" size="small" startIcon={Copy} onClick={copyHash}>{t('slaHistory.frozen.copy')}</Button>
          </p>
        </Alert>
      )}

      <Card padding="none">
        <Card.Header className="px-6 pt-5">
          <Card.Title>{t('slaHistory.tableTitle', { period: periodLabel })}</Card.Title>
          {data?.as_of && (
            <Card.Description>
              {data.frozen ? t('slaHistory.asOfFrozen', { date: formatDateTime(data.as_of) }) : t('slaHistory.asOf', { date: formatDateTime(data.as_of) })}
            </Card.Description>
          )}
        </Card.Header>
        <Card.Content className="px-0 pb-2">
          {loading && !data ? (
            <div className="space-y-2 px-6 pb-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : data ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[64rem] text-sm text-ink-secondary">
                <caption className="sr-only">{t('slaHistory.caption', { period: periodLabel })}</caption>
                <thead>
                  <tr className="text-xs text-ink-muted">
                    <th scope="col" rowSpan={2} className="px-3 py-2 text-start font-medium">{t('slaHistory.col.category')}</th>
                    <th scope="col" rowSpan={2} className="px-3 py-2 text-start font-medium">{t('slaHistory.col.entity')}</th>
                    <th scope="col" rowSpan={2} className="px-3 py-2 text-end font-medium">{t('slaHistory.col.received')}</th>
                    <th scope="colgroup" colSpan={STATES.length} className="border-s border-line-subtle px-3 pt-2 text-center font-semibold text-ink">{t('slaHistory.col.acknowledge')}</th>
                    <th scope="colgroup" colSpan={STATES.length} className="border-s border-line-subtle px-3 pt-2 text-center font-semibold text-ink">{t('slaHistory.col.triage')}</th>
                    <th scope="col" rowSpan={2} className="border-s border-line-subtle px-3 py-2 text-end font-medium">{t('slaHistory.col.escalated')}</th>
                  </tr>
                  <tr className="border-b border-line text-xs text-ink-muted">
                    {['acknowledge', 'triage'].map((clock) =>
                      STATES.map((state) => (
                        <th key={`${clock}-${state}`} scope="col" className={`px-3 pb-2 text-end font-medium ${state === 'met' ? 'border-s border-line-subtle' : ''}`}>
                          {t(`slaHistory.state.${state}`)}
                        </th>
                      )),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(data.rows || []).map((row, i) => (
                    <tr key={`${row.category}-${row.entity_code}-${i}`} className="border-b border-line-subtle">
                      <th scope="row" className="px-3 py-2 text-start font-normal text-ink" dir="auto">
                        {row.category || t('slaHistory.uncategorised')}
                      </th>
                      <td className="px-3 py-2" dir="auto">{row.entity_code ? localized(row.entity_name) || row.entity_code : t('slaHistory.tenant')}</td>
                      {cells(row)}
                    </tr>
                  ))}
                  {data.total && (
                    <tr className="font-semibold text-ink">
                      <th scope="row" colSpan={2} className="px-3 py-2 text-start">{t('slaHistory.total')}</th>
                      {cells(data.total)}
                    </tr>
                  )}
                </tbody>
              </table>
              {(data.rows || []).length === 0 && <p className="px-6 py-4 text-sm text-ink-muted">{t('slaHistory.none')}</p>}
              <p className="px-6 pt-2 text-xs text-ink-muted">{t('slaHistory.note', { n: below })}</p>
            </div>
          ) : null}
        </Card.Content>
      </Card>

      {readsAll && frozenList.length > 0 && (
        <Card>
          <Card.Header>
            <Card.Title className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              {t('slaHistory.frozenList.title')}
            </Card.Title>
            <Card.Description>{t('slaHistory.frozenList.description')}</Card.Description>
          </Card.Header>
          <Card.Content>
            <ul className="divide-y divide-line-subtle">
              {frozenList.map((f) => {
                const label = f.quarter || rangeLabel(t, f);
                return (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-sm text-ink">
                      <span className="font-medium">{label}</span>
                      <span className="ms-2 text-xs text-ink-muted">
                        {t('slaHistory.frozenList.by', { date: formatDate(f.frozen_at), name: f.frozen_by?.name || t('slaHistory.frozen.someone') })}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="small"
                      onClick={() => {
                        if (f.quarter) {
                          setChoice(f.quarter);
                          setPeriod({ quarter: f.quarter });
                        } else {
                          const { first: start, last: end } = periodDays(f);
                          setChoice(CUSTOM);
                          setDates({ start, end });
                          setPeriod({ start, end });
                        }
                      }}
                    >
                      {t('slaHistory.frozenList.open')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Card.Content>
        </Card>
      )}

      <Modal
        isOpen={confirming}
        onClose={freezing ? () => {} : () => setConfirming(false)}
        title={t('slaHistory.freeze.confirmTitle', { period: periodLabel })}
        size="small"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={freezing}>{t('common:actions.cancel')}</Button>
            <Button onClick={freeze} isLoading={freezing}>{t('slaHistory.freeze.button')}</Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">{t('slaHistory.freeze.confirmBody')}</p>
      </Modal>
    </div>
  );
};

export default SlaHistory;
