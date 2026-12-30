// src/pages/admin/AuditLogs.jsx
//
// The audit log (XPAI-152, AUDIT_LOG.md): who did what, and when, for the
// tenant admin (tenant:manage). GET /audit-log/, newest first, read-only.
//
// - Filters: event, case number, dates, free text (event, case number,
//   username). Clicking a person's name filters to that person.
// - Events read in words: a known code has its own wording, any other has its
//   underscores turned into spaces.
// - The backend leaves out events about cases this admin can't open, without a
//   trace; the page says nothing about hidden entries either.
// - A failed load says so, with a retry; it never reads "No activity".
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Activity, Search, X } from 'lucide-react';
import Card from '../../components/ui/Card';
import Table, { TableLoading } from '../../components/ui/Table';
import Skeleton from '../../components/ui/Skeleton';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Pagination from '../../components/ui/Pagination';
import { auditLogAPI } from '../../api/auditLog';
import { describeError } from '../../utils/errors';
import { parseServerDate } from '../../utils/formatters';
import { intlLocale } from '../../utils/locale';
import { casePath } from '../../utils/navigation';
import useSEO from '../../hooks/useSEO';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import i18n from '../../i18n';

const PAGE_SIZE = 50;

/** An event code in words: our wording when we have it, else the code with spaces. */
const eventLabel = (code) => {
  const text = String(code || '').replace(/_/g, ' ').trim();
  return i18n.t(`audit.actions.${code}`, { ns: 'admin', defaultValue: text.charAt(0).toUpperCase() + text.slice(1) });
};

const eventVariant = (code = '') => {
  if (/blocked|refused|breach|deleted|failed|locked/.test(code)) return 'danger';
  if (/created|added|recorded|approved/.test(code)) return 'success';
  if (/changed|updated|set|reassigned|transferred/.test(code)) return 'warning';
  return 'info';
};

/** A role in words, with the entity it is held for: "Entity admin (acme_bank)". */
const roleText = (roleName, code, entity) => {
  if (!code) return null;
  const name = code === 'reporter' ? i18n.t('userRole.reporter', { ns: 'common' }) : roleName(code);
  return entity ? i18n.t('audit.roleWithEntity', { ns: 'admin', role: name, entity }) : name;
};

// Details differ per event. A blocked access attempt shows the path tried and
// why; a shared section its version and the types it updated; role events the
// person and the roles or entities in words (XPAI-232); anything else its
// plain fields as "key: value".
const detailsText = (item, roleName) => {
  const d = item?.details;
  if (d == null) return '';
  if (typeof d !== 'object') return String(d);
  const person = d.user?.name || d.user?.id || null;
  if (item.event === 'role_holding_changed') {
    return i18n.t('audit.change', {
      ns: 'admin',
      name: person || '—',
      from: roleText(roleName, d.from, d.from_entity_code) || '—',
      to: roleText(roleName, d.to, d.to_entity_code) || '—',
    });
  }
  if (item.event === 'entity_admin_moved') {
    return i18n.t('audit.change', { ns: 'admin', name: person || '—', from: d.from_entity_code || '—', to: d.to_entity_code || '—' });
  }
  if (item.event === 'user_created' && person) {
    const role = roleText(roleName, d.role, d.entity_code);
    return role ? i18n.t('audit.created', { ns: 'admin', name: person, role }) : person;
  }
  if (item.event === 'access_blocked_excluded') {
    const reasons = Array.isArray(d.reasons)
      ? d.reasons.map((r) => i18n.t(r === 'manual' ? 'exclusions.manual' : `exclusions.autoReason.${r}`, { ns: 'cases', defaultValue: r })).join(', ')
      : null;
    return [[d.method, d.path].filter(Boolean).join(' '), d.via, reasons].filter(Boolean).join(' · ');
  }
  if (item.event === 'shared_section_published') {
    const affected = Array.isArray(d.affected) ? d.affected : [];
    return [
      d.section_key && d.version != null ? `${d.section_key} v${d.version}` : d.section_key,
      i18n.t('audit.sharedPublished', { ns: 'admin', count: affected.length }),
      affected.length ? affected.map((type) => type?.name || type?.code).filter(Boolean).join(', ') : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return Object.entries(d)
    .filter(([, v]) => v != null && typeof v !== 'object')
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
};

/** Typing settles for a moment before it becomes a request. */
const useSettled = (value, delay = 400) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return settled;
};

const AuditLogs = () => {
  const { t } = useTranslation('admin');
  // Loads the case texts that detailsText() reads for blocked-access reasons.
  useTranslation('cases');
  // Role names for role changes; an admin gets every role, retired ones too.
  const { nameFor } = useOrgRoles({ activeOnly: false });
  const { orgSlug } = useParams();
  useSEO({ title: t('audit.title'), description: t('audit.seoDescription'), noIndex: true });

  const [search, setSearch] = useState('');
  const [caseNumber, setCaseNumber] = useState('');
  const [event, setEvent] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [actor, setActor] = useState(null); // { id, name }
  const [page, setPage] = useState(1);

  const q = useSettled(search.trim());
  const reportNumber = useSettled(caseNumber.trim().replace(/^#/, ''));

  const [data, setData] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Any filter change starts again at page 1.
  useEffect(() => setPage(1), [q, reportNumber, event, start, end, actor]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await auditLogAPI.list({ event, reportNumber, actorId: actor?.id, q, start, end, page, pageSize: PAGE_SIZE });
      setData(res);
      // Keep the event list from the first answer, so a filter doesn't shrink its own choices.
      if (Array.isArray(res?.events)) setEvents((prev) => (prev.length ? prev : res.events));
    } catch (err) {
      const { code, summary } = describeError(err);
      setData(null);
      setError(code === 'invalid_period' ? { period: true, text: t('audit.errors.invalidPeriod') } : { text: summary });
    } finally {
      setLoading(false);
    }
  }, [event, reportNumber, actor, q, start, end, page, t]);

  useEffect(() => {
    load();
  }, [load]);

  const items = Array.isArray(data?.items) ? data.items : [];
  const pages = data?.pages || 1;
  const filtered = Boolean(q || reportNumber || event || start || end || actor);

  const eventOptions = useMemo(
    () => events.map((code) => ({ value: code, label: eventLabel(code) })).sort((a, b) => a.label.localeCompare(b.label, intlLocale())),
    [events],
  );

  const clearFilters = () => {
    setSearch('');
    setCaseNumber('');
    setEvent('');
    setStart('');
    setEnd('');
    setActor(null);
  };

  const personOf = (item) => {
    const a = item?.actor || {};
    if (a.type === 'reporter') return t('audit.actor.reporter');
    if (a.type === 'system' || (!a.name && !a.id)) return t('audit.system');
    if (a.type === 'agent') return a.name ? t('audit.actor.agent', { name: a.name }) : t('audit.actor.agentUnnamed');
    return a.name || t('audit.actor.unknown');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('audit.title')}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('audit.intro')}</p>
      </div>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Input
              label={t('audit.filter.search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              startAdornment={<Search className="h-4 w-4 text-ink-subtle" aria-hidden="true" />}
              helperText={t('audit.filter.searchHint')}
            />
          </div>
          <Select label={t('audit.filter.event')} value={event} onChange={(e) => setEvent(e.target.value)}>
            <option value="">{t('audit.filter.allEvents')}</option>
            {eventOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Input label={t('audit.filter.case')} value={caseNumber} onChange={(e) => setCaseNumber(e.target.value)} dir="ltr" />
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" label={t('audit.filter.from')} value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} />
            <Input type="date" label={t('audit.filter.to')} value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        {(actor || filtered) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {actor && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-fg">
                {t('audit.filter.person', { name: actor.name })}
                <button
                  type="button"
                  onClick={() => setActor(null)}
                  aria-label={t('audit.filter.removePerson', { name: actor.name })}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-hover"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            )}
            {filtered && (
              <Button variant="ghost" size="small" onClick={clearFilters}>
                {t('audit.filter.clear')}
              </Button>
            )}
          </div>
        )}
      </Card>

      {error?.period && <Alert variant="warning">{error.text}</Alert>}
      {error && !error.period && (
        <Alert variant="error">
          <p>{t('audit.loadFailed', { error: error.text })}</p>
          <Button variant="secondary" size="small" className="mt-2" onClick={load}>
            {t('common:actions.retry')}
          </Button>
        </Alert>
      )}

      {!error && (
        <Card padding="none">
          <Table>
            <Table.Header>
              <Table.Row hover={false}>
                <Table.Head>{t('audit.columns.created_at')}</Table.Head>
                <Table.Head>{t('audit.columns.action')}</Table.Head>
                <Table.Head>{t('audit.columns.user')}</Table.Head>
                <Table.Head>{t('audit.columns.case')}</Table.Head>
                <Table.Head>{t('audit.columns.details')}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {loading ? (
                <TableLoading
                  rows={8}
                  cells={[
                    <Skeleton.Text key="t" size="xs" className="w-36" />,
                    <Skeleton.Badge key="e" className="w-24" />,
                    <Skeleton.Text key="u" className="w-28" />,
                    <Skeleton.Text key="c" className="w-20" />,
                    <Skeleton.Text key="d" className="w-56" />,
                  ]}
                />
              ) : items.length === 0 ? (
                <Table.Empty
                  message={filtered ? t('audit.emptyFiltered') : t('audit.emptyTitle')}
                  description={filtered ? t('audit.emptyFilteredHint') : t('audit.emptyDescription')}
                  icon={Activity}
                />
              ) : (
                items.map((item, idx) => {
                  const canFilterByPerson = item.actor?.type === 'staff' && item.actor?.id && item.actor?.id !== actor?.id;
                  return (
                    <Table.Row key={item.id || idx} hover={false}>
                      <Table.Cell className="whitespace-nowrap text-xs text-ink-muted">
                        {parseServerDate(item.at)?.toLocaleString(intlLocale()) || t('audit.noDate')}
                      </Table.Cell>
                      <Table.Cell>
                        <Badge variant={eventVariant(item.event)} size="small">
                          {eventLabel(item.event)}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        {canFilterByPerson ? (
                          <button
                            type="button"
                            onClick={() => setActor({ id: item.actor.id, name: item.actor.name || personOf(item) })}
                            title={t('audit.filter.byPerson', { name: personOf(item) })}
                            className="min-h-6 text-start text-sm font-medium text-link hover:text-link-hover hover:underline"
                            dir="auto"
                          >
                            {personOf(item)}
                          </button>
                        ) : (
                          <span className="text-sm font-medium text-ink" dir="auto">
                            {personOf(item)}
                          </span>
                        )}
                      </Table.Cell>
                      <Table.Cell className="whitespace-nowrap">
                        {item.report_number ? (
                          item.report_id ? (
                            <Link to={casePath(orgSlug, item.report_id)} className="text-sm text-link hover:text-link-hover hover:underline" dir="ltr">
                              #{item.report_number}
                            </Link>
                          ) : (
                            <span className="text-sm text-ink-secondary" dir="ltr">
                              #{item.report_number}
                            </span>
                          )
                        ) : (
                          <span className="text-ink-subtle">—</span>
                        )}
                      </Table.Cell>
                      <Table.Cell>
                        <p className="max-w-md break-words text-sm text-ink-muted" dir="auto">
                          {detailsText(item, nameFor) || '—'}
                        </p>
                      </Table.Cell>
                    </Table.Row>
                  );
                })
              )}
            </Table.Body>
          </Table>

          {pages > 1 && (
            <div className="border-t border-line px-6 py-4">
              <Pagination currentPage={page} totalPages={pages} onPageChange={setPage} />
            </div>
          )}
        </Card>
      )}
    </div>
  );
};

export default AuditLogs;
