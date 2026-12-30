// src/pages/admin/SharedSections.jsx
//
// Shared sections (XPAI-230): sections many report types use, such as
// `sec_reporter`, stored once. One edit here, published, updates every draft
// and active type that uses the section; retired types are left alone.
//
// Anyone with report_type:manage sees the list and edits drafts. Only the
// admin shares a section (the same rule as approving report types, XPAI-104).
import { useEffect, useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Layers, Lock, Share2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import Modal from '../../components/ui/Modal';
import { reportTypesAPI, sharedSectionsAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import useSEO from '../../hooks/useSEO';
import { staffPath } from '../../utils/navigation';
import { canApproveReportTypes } from '../../utils/permissions';
import { describeError } from '../../utils/errors';
import { formatDate } from '../../utils/formatters';
import { reportTypeStatus } from '../../utils/reportTypes';
import { personName } from '../../utils/sharedSections';

const selectClass =
  'block h-10 w-full rounded-lg border border-line bg-subtle px-3 text-base text-ink outline-none hover:border-line-strong focus:border-line-accent focus:ring-2 focus:ring-accent-ring sm:text-sm';

/** Every section key the organization's draft and active types use, with the types using it. */
const collectSections = async () => {
  const byKey = new Map();
  for (let page = 1, pages = 1; page <= pages && page <= 20; page += 1) {
    const data = await reportTypesAPI.listReportTypes({ page, pageSize: 100, includeSections: true });
    pages = data?.total_pages || 1;
    for (const type of data?.items || []) {
      // Sharing reads only draft and active types, so a section left only in
      // retired types can't be shared (the API answers 404). Leave them out (XPAI-230).
      if (reportTypeStatus(type) === 'inactive') continue;
      for (const section of type.sections || []) {
        const key = section.section_key;
        if (!key) continue;
        const entry = byKey.get(key) || { key, titles: new Map(), types: [] };
        entry.titles.set(section.title || '', (entry.titles.get(section.title || '') || 0) + 1);
        entry.types.push({ id: type.id || type._id, name: type.name, status: reportTypeStatus(type) });
        byKey.set(key, entry);
      }
    }
  }
  return [...byKey.values()]
    .map((entry) => ({
      key: entry.key,
      // The wording most types have, as the label.
      title: [...entry.titles.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
      types: entry.types,
    }))
    .sort((a, b) => b.types.length - a.types.length || a.key.localeCompare(b.key));
};

const ShareModal = ({ isOpen, onClose, sharedKeys, onShared }) => {
  const { t } = useTranslation('reportTypes');
  const keyId = useId();
  const fromId = useId();
  const [sections, setSections] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [key, setKey] = useState('');
  const [from, setFrom] = useState('');
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    let live = true;
    setSections(null);
    setLoadError('');
    setKey('');
    setFrom('');
    setError('');
    collectSections()
      .then((list) => live && setSections(list.filter((s) => !sharedKeys.includes(s.key))))
      .catch((err) => live && setLoadError(describeError(err).summary));
    return () => {
      live = false;
    };
  }, [isOpen, sharedKeys]);

  const chosen = sections?.find((s) => s.key === key) || null;

  const share = async () => {
    if (!key) return;
    setSharing(true);
    setError('');
    try {
      await sharedSectionsAPI.share(key, from || null);
      toast.success(t('shared.share.done', { key }));
      onShared(key);
    } catch (err) {
      setError(describeError(err).summary);
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('shared.share.title')}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={sharing}>
            {t('common:actions.cancel')}
          </Button>
          <Button onClick={share} isLoading={sharing} disabled={!key}>
            {t('shared.share.confirm')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-secondary">{t('shared.share.intro')}</p>
        {loadError && <Alert variant="error">{loadError}</Alert>}
        {!sections && !loadError && <Skeleton className="h-10 w-full" />}
        {sections && sections.length === 0 && <p className="text-sm text-ink-muted">{t('shared.share.none')}</p>}
        {sections && sections.length > 0 && (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={keyId} className="text-sm font-medium text-ink-secondary">
                {t('shared.share.section')}
              </label>
              <select
                id={keyId}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setFrom('');
                }}
                className={selectClass}
              >
                <option value="">{t('shared.share.pick')}</option>
                {sections.map((s) => (
                  <option key={s.key} value={s.key}>
                    {t('shared.share.option', { title: s.title || s.key, key: s.key, count: s.types.length })}
                  </option>
                ))}
              </select>
            </div>
            {chosen && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={fromId} className="text-sm font-medium text-ink-secondary">
                  {t('shared.share.from')}
                </label>
                <select id={fromId} value={from} onChange={(e) => setFrom(e.target.value)} className={selectClass}>
                  <option value="">{t('shared.share.fromDefault')}</option>
                  {chosen.types.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name} ({t(`shared.status.${type.status}`, { defaultValue: type.status })})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-ink-muted">{t('shared.share.fromHint')}</p>
              </div>
            )}
            {chosen && (
              <p className="rounded-lg bg-subtle px-3 py-2.5 text-xs leading-relaxed text-ink-secondary">
                {t('shared.share.effect', { count: chosen.types.length })}
              </p>
            )}
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </div>
    </Modal>
  );
};

const SharedSections = () => {
  const { t } = useTranslation('reportTypes');
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const canApprove = canApproveReportTypes(user);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);

  useSEO({ title: t('shared.title'), noIndex: true });

  const load = () => {
    setError('');
    sharedSectionsAPI
      .list()
      .then((data) => setItems(data?.items || []))
      .catch((err) => {
        setItems([]);
        setError(describeError(err).summary);
      });
  };
  useEffect(load, []);

  const sharedKeys = useMemo(() => (items || []).map((item) => item.section_key), [items]);
  const editPath = (key) => staffPath(user?.organization_slug, `report-types/shared-sections/${encodeURIComponent(key)}`);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Button
            variant="ghost"
            size="small"
            startIcon={ArrowLeft}
            to={staffPath(user?.organization_slug, 'report-types')}
            className="-ms-2 mb-2"
          >
            {t('shared.backToTypes')}
          </Button>
          <h1 className="text-2xl font-bold text-ink">{t('shared.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">{t('shared.intro')}</p>
        </div>
        {canApprove && (
          <Button startIcon={Share2} onClick={() => setSharing(true)}>
            {t('shared.share.button')}
          </Button>
        )}
      </div>

      {!canApprove && (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft px-4 py-2.5 text-sm text-info-fg" role="note">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('shared.adminOnly')}
        </p>
      )}

      {error && <Alert variant="error">{error}</Alert>}

      {!items ? (
        <Card>
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </Card>
      ) : items.length === 0 ? (
        !error && (
          <Card>
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Layers className="h-8 w-8 text-ink-muted" aria-hidden="true" />
              <p className="text-base font-semibold text-ink">{t('shared.empty')}</p>
              <p className="max-w-md text-sm text-ink-muted">{canApprove ? t('shared.emptyHintAdmin') : t('shared.emptyHint')}</p>
            </div>
          </Card>
        )
      ) : (
        <Card padding="none">
          <Table>
            <Table.Header>
              <Table.Row hover={false}>
                <Table.Head>{t('shared.columns.section')}</Table.Head>
                <Table.Head>{t('shared.columns.version')}</Table.Head>
                <Table.Head>{t('shared.columns.usedBy')}</Table.Head>
                <Table.Head>{t('shared.columns.draft')}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((item) => (
                <Table.Row key={item.section_key} onClick={() => navigate(editPath(item.section_key))}>
                  <Table.Cell>
                    <span className="block font-medium text-ink" dir="auto">
                      {item.title || item.section_key}
                    </span>
                    <code className="text-xs text-ink-muted">{item.section_key}</code>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="block text-sm text-ink">{t('shared.versionN', { version: item.version })}</span>
                    {item.published_at && (
                      <span className="block text-xs text-ink-muted">
                        {personName(item.published_by)
                          ? t('shared.publishedBy', { date: formatDate(item.published_at), name: personName(item.published_by) })
                          : t('shared.publishedOn', { date: formatDate(item.published_at) })}
                      </span>
                    )}
                  </Table.Cell>
                  <Table.Cell>{t('shared.usedBy', { count: item.used_by ?? 0 })}</Table.Cell>
                  <Table.Cell>
                    {item.has_draft ? (
                      <Badge variant="warning" size="small">
                        {t('shared.hasDraft')}
                      </Badge>
                    ) : (
                      <span className="text-sm text-ink-muted">{t('shared.noDraft')}</span>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </Card>
      )}

      {canApprove && (
        <ShareModal
          isOpen={sharing}
          onClose={() => setSharing(false)}
          sharedKeys={sharedKeys}
          onShared={(key) => {
            setSharing(false);
            navigate(editPath(key));
          }}
        />
      )}
    </div>
  );
};

export default SharedSections;
