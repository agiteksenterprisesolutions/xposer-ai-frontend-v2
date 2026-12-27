// src/pages/staff/BoardPacks.jsx
//
// The quarterly Board and Audit Committee packs (XPAI-177): one per quarter,
// with how much of its free text is still waiting for review. Generating a
// pack takes the numbers from live data and keeps them as a snapshot.
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus2, Presentation } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Table from '../../components/ui/Table';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import Modal from '../../components/ui/Modal';
import { boardPacksAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import useSEO from '../../hooks/useSEO';
import { staffPath } from '../../utils/navigation';
import { describeError } from '../../utils/errors';
import { formatDate } from '../../utils/formatters';
import { recentQuarters } from '../../utils/quarters';
import { byName, quarterText } from '../../utils/boardPack';

const GenerateModal = ({ isOpen, onClose, packs, onOpen }) => {
  const { t } = useTranslation('boardPack');
  const quarterId = useId();
  const quarters = recentQuarters();
  const [quarter, setQuarter] = useState(quarters[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setQuarter(recentQuarters()[0]);
      setError(null);
    }
  }, [isOpen]);

  const existing = packs.find((p) => p.quarter === quarter);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const pack = await boardPacksAPI.generate(quarter);
      onOpen(pack.id);
    } catch (err) {
      const d = describeError(err);
      const messages = {
        pack_exists: t('generate.exists'),
        invalid_quarter: t('generate.badQuarter'),
        future_quarter: t('generate.badQuarter'),
        read_all_required: t('errors.readAll'),
        board_pack_only: t('errors.noAccess'),
      };
      setError({ code: d.code, message: messages[d.code] || d.summary });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('generate.title')}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          {existing ? (
            <Button onClick={() => onOpen(existing.id)}>{t('generate.openExisting')}</Button>
          ) : (
            <Button startIcon={FilePlus2} onClick={generate} isLoading={busy}>
              {t('generate.confirm')}
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={quarterId} className="text-sm font-medium text-ink-secondary">
            {t('generate.quarter')}
          </label>
          <select
            id={quarterId}
            value={quarter}
            onChange={(e) => setQuarter(e.target.value)}
            className="block h-10 w-full rounded-lg border border-line bg-subtle px-3 text-base text-ink outline-none hover:border-line-strong focus:border-line-accent focus:ring-2 focus:ring-accent-ring sm:text-sm"
          >
            {quarters.map((q, i) => (
              <option key={q} value={q}>
                {i === 0 ? t('generate.current', { quarter: quarterText(q) }) : quarterText(q)}
              </option>
            ))}
          </select>
        </div>
        {existing ? (
          <Alert variant="info">{t('generate.alreadyThere', { quarter: quarterText(quarter) })}</Alert>
        ) : (
          <p className="text-sm text-ink-secondary">{t('generate.explain')}</p>
        )}
        {error && <Alert variant="error">{error.message}</Alert>}
      </div>
    </Modal>
  );
};

const BoardPacks = () => {
  const { t } = useTranslation('boardPack');
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [packs, setPacks] = useState(null);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);

  useSEO({ title: t('list.title'), noIndex: true });

  useEffect(() => {
    boardPacksAPI
      .list()
      .then((data) => setPacks(data?.items || []))
      .catch((err) => {
        setPacks([]);
        const d = describeError(err);
        setError(d.code === 'read_all_required' ? t('errors.readAll') : d.code === 'board_pack_only' ? t('errors.noAccess') : d.summary);
      });
  }, [t]);

  const packPath = (id) => staffPath(user?.organization_slug, `board-pack/${id}`);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('list.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">{t('list.intro')}</p>
        </div>
        <Button startIcon={FilePlus2} onClick={() => setGenerating(true)} disabled={!packs}>
          {t('list.generate')}
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {!packs ? (
        <Card>
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </Card>
      ) : packs.length === 0 ? (
        !error && (
          <Card>
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Presentation className="h-8 w-8 text-ink-muted" aria-hidden="true" />
              <p className="text-base font-semibold text-ink">{t('list.empty')}</p>
              <p className="max-w-md text-sm text-ink-muted">{t('list.emptyHint')}</p>
            </div>
          </Card>
        )
      ) : (
        <Card padding="none">
          <Table>
            <Table.Header>
              <Table.Row hover={false}>
                <Table.Head>{t('list.columns.quarter')}</Table.Head>
                <Table.Head>{t('list.columns.generated')}</Table.Head>
                <Table.Head>{t('list.columns.numbersAt')}</Table.Head>
                <Table.Head>{t('list.columns.text')}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {packs.map((pack) => {
                const counts = pack.item_counts || {};
                return (
                  <Table.Row key={pack.id} onClick={() => navigate(packPath(pack.id))}>
                    <Table.Cell>
                      <span className="font-medium text-ink">
                        {quarterText(pack.quarter)}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block text-sm text-ink">{formatDate(pack.created_at)}</span>
                      {byName(pack.created_by) && <span className="block text-xs text-ink-muted">{byName(pack.created_by)}</span>}
                    </Table.Cell>
                    <Table.Cell>{pack.numbers_at ? formatDate(pack.numbers_at, 'MMM dd, yyyy HH:mm') : '—'}</Table.Cell>
                    <Table.Cell>
                      <span className="flex flex-wrap gap-1.5">
                        {counts.pending > 0 && (
                          <Badge variant="warning" size="small">
                            {t('list.pending', { count: counts.pending })}
                          </Badge>
                        )}
                        <Badge variant="success" size="small">
                          {t('list.approved', { count: counts.approved || 0 })}
                        </Badge>
                        {counts.rejected > 0 && (
                          <Badge variant="default" size="small">
                            {t('list.rejected', { count: counts.rejected })}
                          </Badge>
                        )}
                      </span>
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table>
        </Card>
      )}

      <GenerateModal
        isOpen={generating}
        onClose={() => setGenerating(false)}
        packs={packs || []}
        onOpen={(id) => {
          setGenerating(false);
          navigate(packPath(id));
        }}
      />
    </div>
  );
};

export default BoardPacks;
