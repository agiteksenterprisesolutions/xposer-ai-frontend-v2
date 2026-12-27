// src/pages/staff/BoardPack.jsx
//
// One quarter's Board and Audit Committee pack (XPAI-177): the numbers
// section by section, the free text waiting for review, and the downloads
// (PDF and Excel, English and Arabic).
//
// Small counts arrive as null and show as "fewer than N". Free text is only
// printed once approved, by someone other than the person who generated the
// pack; the buttons are hidden for them (the server refuses with own_pack).
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Check, Download, FileSpreadsheet, FileText, Pencil, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import { ConfirmationModal } from '../../components/ui/Modal';
import { boardPacksAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import useSEO from '../../hooks/useSEO';
import { staffPath } from '../../utils/navigation';
import { describeError } from '../../utils/errors';
import { formatDate } from '../../utils/formatters';
import { intlLocale } from '../../utils/locale';
import { saveBlob } from '../../utils/download';
import { blobErrorBody, byName, humanise, isOwnPack, quarterText, readCount, readGroup, readRatio } from '../../utils/boardPack';

const fieldClass =
  'block w-full rounded-lg border border-line bg-subtle px-3 py-2 text-base text-ink outline-none hover:border-line-strong focus:border-line-accent focus:ring-2 focus:ring-accent-ring sm:text-sm';

/** The message for a refused call, by its code. */
const useErrorText = () => {
  const { t } = useTranslation('boardPack');
  return useCallback(
    (err) => {
      const d = describeError(err);
      const known = {
        own_pack: t('errors.ownPack'),
        rejected: t('errors.rejected'),
        read_all_required: t('errors.readAll'),
        board_pack_only: t('errors.noAccess'),
        not_found: t('errors.notFound'),
      };
      return known[d.code] || d.summary;
    },
    [t],
  );
};

const Section = ({ id, title, note, children }) => (
  <Card>
    <section aria-labelledby={id}>
      <Card.Header>
        <h2 id={id} className="text-base font-semibold tracking-[-0.01em] text-ink sm:text-lg">
          {title}
        </h2>
        {note && <p className="mt-1 text-sm text-ink-muted">{note}</p>}
      </Card.Header>
      <Card.Content>{children}</Card.Content>
    </section>
  </Card>
);

/** A count, or "fewer than N" when it is hidden. */
const Count = ({ value, below, className = '' }) => {
  const { t } = useTranslation('boardPack');
  const { count, hidden } = readCount(value);
  if (hidden) return <span className={`text-ink-muted ${className}`}>{t('fewerThan', { count: Number(below) || 5 })}</span>;
  return <span className={`tabular-nums ${className}`}>{new Intl.NumberFormat(intlLocale()).format(count)}</span>;
};

const Tile = ({ label, children, sub }) => (
  <div className="rounded-xl border border-line bg-surface px-4 py-3">
    <p className="text-xs font-medium text-ink-muted">{label}</p>
    <p className="mt-1 text-2xl font-semibold text-ink">{children}</p>
    {sub && <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>}
  </div>
);

/** Rows of label, bar and count; hidden counts show as "fewer than N" with no bar. */
const Bars = ({ rows, labelOf, below }) => {
  const { t } = useTranslation('boardPack');
  if (!rows.length) return <p className="text-sm text-ink-muted">{t('none')}</p>;
  const max = Math.max(1, ...rows.map((r) => r.count || 0));
  return (
    <ul className="space-y-1">
      {rows.map((row) => (
        <li key={row.key} className="flex items-center gap-3 px-1 py-1.5">
          <span className="w-44 shrink-0 truncate text-sm text-ink-secondary" dir="auto" title={labelOf(row)}>
            {labelOf(row)}
          </span>
          <span className="relative h-3 min-w-0 flex-1 rounded-full bg-subtle" aria-hidden="true">
            {!row.hidden && row.count > 0 && (
              <span className="absolute inset-y-0 start-0 rounded-full bg-accent" style={{ width: `${Math.max(2, (row.count / max) * 100)}%` }} />
            )}
          </span>
          <span className="w-28 shrink-0 text-end text-sm font-semibold text-ink">
            <Count value={row.hidden ? null : row.count} below={below} />
          </span>
        </li>
      ))}
    </ul>
  );
};

const Numbers = ({ numbers }) => {
  const { t } = useTranslation('boardPack');
  const { t: tc } = useTranslation('cases');
  const below = numbers?.suppressed_below ?? null;
  const locale = intlLocale();
  const pct = (raw) => {
    const r = readRatio(raw);
    if (r.hidden) return <span className="text-ink-muted">{t('hidden')}</span>;
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(r.value * 100)}%`;
  };
  const summary = numbers?.summary || {};
  const ttc = summary.time_to_close_days || {};
  const days = (v) => t('days', { count: Number(v), value: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v) });
  const trend = Array.isArray(numbers?.trend) ? numbers.trend : [];
  const sla = numbers?.sla || {};
  const outcomes = numbers?.outcomes || {};
  const outcomeLabel = (group) => (row) => tc(`outcome.${group}.${row.key}`, { defaultValue: row.label || humanise(row.key) });

  return (
    <div className="flex flex-col gap-6">
      {below && <p className="text-sm text-ink-muted">{t('suppressedNote', { count: Number(below) })}</p>}

      <Section id="bp-summary" title={t('sections.summary')}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Tile label={t('summary.received')}>
            <Count value={summary.received} below={below} />
          </Tile>
          <Tile label={t('summary.closed')}>
            <Count value={summary.closed} below={below} />
          </Tile>
          <Tile label={t('summary.anonymousShare')}>{pct(summary.anonymous_share)}</Tile>
          <Tile label={t('summary.substantiation')}>{pct(summary.substantiation_rate)}</Tile>
          <Tile
            label={t('summary.timeToClose')}
            sub={ttc.p90 != null && !ttc.suppressed ? t('summary.p90', { value: days(ttc.p90) }) : null}
          >
            {ttc.median != null && !ttc.suppressed ? days(ttc.median) : <span className="text-ink-muted">{t('hidden')}</span>}
          </Tile>
          <Tile label={t('summary.retaliation')}>
            <Count value={summary.retaliation_reports} below={below} />
          </Tile>
        </div>
      </Section>

      <Section id="bp-trend" title={t('sections.trend')}>
        {trend.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-start text-xs text-ink-muted">
                  <th scope="col" className="py-2 pe-4 text-start font-medium">{t('trend.quarter')}</th>
                  <th scope="col" className="py-2 pe-4 text-end font-medium">{t('trend.received')}</th>
                  <th scope="col" className="py-2 text-end font-medium">{t('trend.closed')}</th>
                </tr>
              </thead>
              <tbody>
                {trend.map((row) => (
                  <tr key={row.quarter} className="border-b border-line-subtle last:border-0">
                    <th scope="row" className="py-2 pe-4 text-start font-medium text-ink">{quarterText(row.quarter)}</th>
                    <td className="py-2 pe-4 text-end text-ink">
                      <Count value={row.received} below={below} />
                    </td>
                    <td className="py-2 text-end text-ink">
                      <Count value={row.closed} below={below} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="bp-themes" title={t('sections.themes')} note={t('themesNote')}>
          <Bars
            rows={readGroup(numbers?.themes)}
            below={below}
            labelOf={(row) => (row.key === '__uncategorised__' ? t('uncategorised') : row.label || row.key)}
          />
        </Section>
        <Section id="bp-channels" title={t('sections.channels')}>
          <Bars
            rows={readGroup(numbers?.channels)}
            below={below}
            labelOf={(row) => tc(`ops.channel.${row.key}`, { defaultValue: row.label || humanise(row.key) })}
          />
        </Section>
      </div>

      <Section id="bp-sla" title={t('sections.sla')}>
        <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span className="text-ink-secondary">
            {t('sla.received')}: <Count value={sla.received} below={below} className="font-semibold text-ink" />
          </span>
          <span className="text-ink-secondary">
            {t('sla.escalated')}: <Count value={sla.escalated} below={below} className="font-semibold text-ink" />
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-muted">
                <th scope="col" className="py-2 pe-4 text-start font-medium">{t('sla.deadline')}</th>
                {['met', 'breached', 'open', 'not_set'].map((k) => (
                  <th key={k} scope="col" className="py-2 pe-4 text-end font-medium last:pe-0">
                    {t(`sla.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {['acknowledge', 'triage'].map((stage) => (
                <tr key={stage} className="border-b border-line-subtle last:border-0">
                  <th scope="row" className="py-2 pe-4 text-start font-medium text-ink">{t(`sla.${stage}`)}</th>
                  {['met', 'breached', 'open', 'not_set'].map((k) => (
                    <td key={k} className="py-2 pe-4 text-end text-ink last:pe-0">
                      <Count value={sla[stage]?.[k]} below={below} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        id="bp-outcomes"
        title={t('sections.outcomes')}
        note={
          outcomes.cases_with_outcome !== undefined
            ? t('outcomes.note', { cases: readCount(outcomes.cases_with_outcome).hidden ? t('fewerThan', { count: Number(below) || 5 }) : outcomes.cases_with_outcome })
            : null
        }
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">{t('outcomes.byOutcome')}</h3>
            <Bars rows={readGroup(outcomes.by_outcome)} below={below} labelOf={outcomeLabel('values')} />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">{t('outcomes.byRootCause')}</h3>
            <Bars rows={readGroup(outcomes.by_root_cause)} below={below} labelOf={outcomeLabel('rootCause')} />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">
              {t('outcomes.actionsByType')} (<Count value={outcomes.total_actions} below={below} />)
            </h3>
            <Bars rows={readGroup(outcomes.actions_by_type)} below={below} labelOf={outcomeLabel('actionType')} />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">{t('outcomes.actionsByStatus')}</h3>
            <Bars rows={readGroup(outcomes.actions_by_status)} below={below} labelOf={outcomeLabel('actionStatus')} />
          </div>
        </div>
      </Section>
    </div>
  );
};

const STATUS_VARIANT = { pending: 'warning', approved: 'success', rejected: 'default' };

/** One free-text item: read it, then approve as written, reword and approve, or reject. */
const TextItem = ({ item, canDecide, onApprove, onReject }) => {
  const { t } = useTranslation('boardPack');
  const { t: tc } = useTranslation('cases');
  const ids = { text: useId(), ar: useId(), reason: useId() };
  const [mode, setMode] = useState('view'); // view | edit | reject
  const [text, setText] = useState('');
  const [textAr, setTextAr] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const startEdit = () => {
    setText(item.text || item.source_text || '');
    setTextAr(item.text_ar || '');
    setMode('edit');
  };
  const run = async (fn) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) setMode('view');
  };

  const kind =
    item.kind === 'action'
      ? item.action_type
        ? t('items.actionOf', { type: tc(`outcome.actionType.${item.action_type}`, { defaultValue: humanise(item.action_type) }) })
        : t('items.action')
      : t('items.lesson');

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.04em] text-ink-muted">{kind}</span>
        <Badge variant={STATUS_VARIANT[item.status] || 'default'} size="small">
          {t(`items.status.${item.status}`, { defaultValue: item.status })}
        </Badge>
        {item.status === 'approved' && item.edited && (
          <Badge variant="info" size="small">
            {t('items.edited')}
          </Badge>
        )}
        {item.decided_at && (
          <span className="text-xs text-ink-muted">
            {byName(item.decided_by)
              ? t('items.decidedBy', { name: byName(item.decided_by), date: formatDate(item.decided_at) })
              : formatDate(item.decided_at)}
          </span>
        )}
      </div>

      {item.status === 'rejected' ? (
        <p className="text-sm italic text-ink-muted">
          {t('items.removed')}
          {item.reason && <> {t('items.reason', { reason: item.reason })}</>}
        </p>
      ) : (
        <>
          {item.status === 'approved' ? (
            <div className="flex flex-col gap-2">
              <p className="whitespace-pre-wrap text-sm text-ink" dir="auto">
                {item.text}
              </p>
              {item.text_ar && (
                <p className="whitespace-pre-wrap text-sm text-ink" lang="ar" dir="rtl">
                  {item.text_ar}
                </p>
              )}
              {item.edited && item.source_text && (
                <details className="text-xs text-ink-muted">
                  <summary className="cursor-pointer">{t('items.asWritten')}</summary>
                  <p className="mt-1 whitespace-pre-wrap" dir="auto">
                    {item.source_text}
                  </p>
                </details>
              )}
            </div>
          ) : (
            <p className="whitespace-pre-wrap text-sm text-ink" dir="auto">
              {item.source_text}
            </p>
          )}

          {canDecide && mode === 'view' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {item.status === 'pending' && (
                <Button size="small" startIcon={Check} onClick={() => run(() => onApprove(item, {}))} isLoading={busy}>
                  {t('items.approve')}
                </Button>
              )}
              <Button size="small" variant="outline" startIcon={Pencil} onClick={startEdit} disabled={busy}>
                {item.status === 'approved' ? t('items.changeWording') : t('items.editApprove')}
              </Button>
              <Button size="small" variant="ghost" startIcon={X} onClick={() => setMode('reject')} disabled={busy}>
                {t('items.reject')}
              </Button>
            </div>
          )}

          {canDecide && mode === 'edit' && (
            <div className="mt-3 flex flex-col gap-3 rounded-lg bg-subtle p-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={ids.text} className="text-sm font-medium text-ink-secondary">
                  {t('items.wording')}
                </label>
                <textarea id={ids.text} rows={4} value={text} onChange={(e) => setText(e.target.value)} className={fieldClass} dir="auto" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={ids.ar} className="text-sm font-medium text-ink-secondary">
                  {t('items.wordingAr')} <span className="font-normal text-ink-muted">{t('common:form.optional')}</span>
                </label>
                <textarea id={ids.ar} rows={3} value={textAr} onChange={(e) => setTextAr(e.target.value)} className={fieldClass} lang="ar" dir="rtl" />
                <p className="text-xs text-ink-muted">{t('items.wordingArHint')}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="small"
                  startIcon={Check}
                  disabled={!text.trim()}
                  isLoading={busy}
                  onClick={() => run(() => onApprove(item, { text: text.trim(), textAr: textAr.trim() }))}
                >
                  {t('items.approveWording')}
                </Button>
                <Button size="small" variant="ghost" onClick={() => setMode('view')} disabled={busy}>
                  {t('common:actions.cancel')}
                </Button>
              </div>
            </div>
          )}

          {canDecide && mode === 'reject' && (
            <div className="mt-3 flex flex-col gap-3 rounded-lg bg-subtle p-3">
              <p className="text-sm text-ink-secondary">{t('items.rejectExplain')}</p>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={ids.reason} className="text-sm font-medium text-ink-secondary">
                  {t('items.rejectReason')} <span className="font-normal text-ink-muted">{t('common:form.optional')}</span>
                </label>
                <input id={ids.reason} value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClass} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="small" variant="danger" startIcon={X} isLoading={busy} onClick={() => run(() => onReject(item, reason.trim()))}>
                  {t('items.rejectConfirm')}
                </Button>
                <Button size="small" variant="ghost" onClick={() => setMode('view')} disabled={busy}>
                  {t('common:actions.cancel')}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </li>
  );
};

const ORDER = { pending: 0, approved: 1, rejected: 2 };

const BoardPack = () => {
  const { id } = useParams();
  const { t } = useTranslation('boardPack');
  const { user } = useAuthStore();
  const errorText = useErrorText();
  const [pack, setPack] = useState(null);
  const [error, setError] = useState('');
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(null);

  useSEO({ title: pack ? t('pack.seoTitle', { quarter: quarterText(pack.quarter) }) : t('list.title'), noIndex: true });

  useEffect(() => {
    boardPacksAPI
      .get(id)
      .then(setPack)
      .catch((err) => setError(errorText(err)));
  }, [id, errorText]);

  const items = useMemo(
    () => [...(pack?.items || [])].sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3)),
    [pack],
  );
  const counts = useMemo(
    () => items.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {}),
    [items],
  );
  const own = isOwnPack(pack, user);

  /** Put one item back into the pack as the server now has it. */
  const replaceItem = (next, fallback) =>
    setPack((p) => ({
      ...p,
      items: (p.items || []).map((item) => (item.id === fallback.id ? { ...fallback, ...(next?.id ? next : next?.item || {}) } : item)),
    }));

  const approve = async (item, { text, textAr }) => {
    try {
      const next = await boardPacksAPI.approve(id, item.id, { text, textAr });
      replaceItem(next, {
        ...item,
        status: 'approved',
        text: text ?? item.text ?? item.source_text,
        text_ar: textAr || item.text_ar || null,
        edited: text != null ? text !== item.source_text : item.edited,
      });
      toast.success(t('items.approved'));
      return true;
    } catch (err) {
      toast.error(errorText(err));
      return false;
    }
  };

  const reject = async (item, reason) => {
    try {
      const next = await boardPacksAPI.reject(id, item.id, reason);
      replaceItem(next, { ...item, status: 'rejected', source_text: null, text: null, text_ar: null, reason: reason || null });
      toast.success(t('items.rejected'));
      return true;
    } catch (err) {
      toast.error(errorText(err));
      return false;
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const next = await boardPacksAPI.refresh(id);
      setPack(next?.numbers ? next : await boardPacksAPI.get(id));
      toast.success(t('pack.refreshed'));
      setRefreshOpen(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setRefreshing(false);
    }
  };

  const download = async (format, lang) => {
    setDownloading(`${format}-${lang}`);
    try {
      const { blob, filename } = await boardPacksAPI.exportPack(id, format, lang);
      saveBlob(blob, filename);
    } catch (err) {
      toast.error(errorText(await blobErrorBody(err)));
    } finally {
      setDownloading(null);
    }
  };

  const listPath = staffPath(user?.organization_slug, 'board-pack');

  if (error && !pack) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="error">{error}</Alert>
        <div>
          <Button variant="secondary" to={listPath} startIcon={ArrowLeft}>
            {t('pack.back')}
          </Button>
        </div>
      </div>
    );
  }
  if (!pack) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const downloads = [
    { format: 'pdf', lang: 'en', icon: FileText },
    { format: 'pdf', lang: 'ar', icon: FileText },
    { format: 'xlsx', lang: 'en', icon: FileSpreadsheet },
    { format: 'xlsx', lang: 'ar', icon: FileSpreadsheet },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Button variant="ghost" size="small" startIcon={ArrowLeft} to={listPath} className="-ms-2 mb-2">
            {t('pack.back')}
          </Button>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('pack.title', { quarter: quarterText(pack.quarter) })}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {byName(pack.created_by)
              ? t('pack.generatedBy', { name: byName(pack.created_by), date: formatDate(pack.created_at) })
              : t('pack.generatedOn', { date: formatDate(pack.created_at) })}
            {pack.numbers_at && <> · {t('pack.numbersAt', { date: formatDate(pack.numbers_at, 'MMM dd, yyyy HH:mm') })}</>}
          </p>
        </div>
        <Button variant="outline" startIcon={RefreshCw} onClick={() => setRefreshOpen(true)}>
          {t('pack.refresh')}
        </Button>
      </div>

      <Card>
        <section aria-labelledby="bp-downloads">
          <Card.Header>
            <h2 id="bp-downloads" className="text-base font-semibold text-ink sm:text-lg">
              {t('downloads.title')}
            </h2>
          </Card.Header>
          <Card.Content>
            <div className="flex flex-wrap gap-2">
              {downloads.map(({ format, lang, icon }) => (
                <Button
                  key={`${format}-${lang}`}
                  variant="outline"
                  startIcon={downloading === `${format}-${lang}` ? undefined : icon}
                  isLoading={downloading === `${format}-${lang}`}
                  disabled={Boolean(downloading)}
                  onClick={() => download(format, lang)}
                >
                  {t(`downloads.${format}_${lang}`)}
                  <Download className="ms-1 h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                </Button>
              ))}
            </div>
            {counts.pending > 0 && (
              <p className="mt-3 text-sm text-warning-fg">{t('downloads.pending', { count: counts.pending })}</p>
            )}
            <p className="mt-2 text-xs text-ink-muted">{t('downloads.arabicNote')}</p>
          </Card.Content>
        </section>
      </Card>

      <Numbers numbers={pack.numbers || {}} />

      <Card>
        <section aria-labelledby="bp-text">
          <Card.Header>
            <h2 id="bp-text" className="text-base font-semibold text-ink sm:text-lg">
              {t('items.title')}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t('items.summary', { pending: counts.pending || 0, approved: counts.approved || 0, rejected: counts.rejected || 0 })}
            </p>
          </Card.Header>
          <Card.Content>
            <div className="flex flex-col gap-4">
              {own ? (
                <Alert variant="info">{t('items.ownPack')}</Alert>
              ) : (
                items.length > 0 && (
                  <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-warning-fg" role="note">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('items.reminder')}
                  </p>
                )
              )}
              {items.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('items.none')}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {items.map((item) => (
                    <TextItem key={item.id} item={item} canDecide={!own} onApprove={approve} onReject={reject} />
                  ))}
                </ul>
              )}
            </div>
          </Card.Content>
        </section>
      </Card>

      <ConfirmationModal
        isOpen={refreshOpen}
        onClose={() => setRefreshOpen(false)}
        onConfirm={refresh}
        isLoading={refreshing}
        variant="primary"
        title={t('pack.refreshTitle')}
        message={t('pack.refreshMessage')}
        confirmText={t('pack.refresh')}
      />
    </div>
  );
};

export default BoardPack;
