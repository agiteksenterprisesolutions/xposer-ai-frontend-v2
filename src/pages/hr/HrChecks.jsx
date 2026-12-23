// src/pages/hr/HrChecks.jsx
//
// "HR checks" (XPAI-131): the checks that are due (their check-in date has
// passed and they aren't completed), oldest first, each opening the case's HR
// view; and the quarter's counts per entity. For hr:detriment only. HR sees
// the case number, entity and dates, never what was reported.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import Card from '../../components/ui/Card';
import Table, { TableLoading } from '../../components/ui/Table';
import Skeleton from '../../components/ui/Skeleton';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import { Select } from '../../components/ui/Input';
import HrStatsCard from '../../components/hr/HrStatsCard';
import { hrChecksAPI } from '../../api/hrChecks';
import { useAuthStore } from '../../store/authStore';
import { staffPath } from '../../utils/navigation';
import { recentQuarters } from '../../utils/quarters';
import { formatDate } from '../../utils/formatters';
import { describeError } from '../../utils/errors';
import useSEO from '../../hooks/useSEO';

const HrChecks = () => {
  const { t } = useTranslation('hr');
  useSEO({ title: t('queue.title') });
  const navigate = useNavigate();
  const orgSlug = useAuthStore((s) => s.user?.organization_slug);
  const quarters = useMemo(recentQuarters, []);
  const [quarter, setQuarter] = useState(quarters[0]);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    hrChecksAPI
      .due()
      .then(setItems)
      .catch((err) => {
        setItems([]);
        setError(describeError(err).summary);
      });
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
          <ClipboardCheck className="h-6 w-6 text-ink-muted" aria-hidden="true" />
          {t('queue.title')}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('queue.intro')}</p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <Card padding="none">
        <Card.Header className="px-6 pt-5">
          <Card.Title>{t('queue.dueTitle')}</Card.Title>
          <Card.Description>{t('queue.dueDescription')}</Card.Description>
        </Card.Header>
        <Table>
          <Table.Header>
            <Table.Row hover={false}>
              <Table.Head>{t('queue.case')}</Table.Head>
              <Table.Head>{t('queue.entity')}</Table.Head>
              <Table.Head>{t('queue.closed')}</Table.Head>
              <Table.Head>{t('queue.checkin')}</Table.Head>
              <Table.Head>{t('queue.due')}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {!items ? (
              <TableLoading
                rows={3}
                cells={[
                  <Skeleton.Text key="c" className="w-24" />,
                  <Skeleton.Text key="e" className="w-16" />,
                  <Skeleton.Text key="cl" className="w-20" />,
                  <Skeleton.Badge key="k" className="w-20" />,
                  <Skeleton.Text key="d" className="w-20" />,
                ]}
              />
            ) : items.length === 0 ? (
              <Table.Empty message={t('queue.none')} icon={ClipboardCheck} />
            ) : (
              items.map((item) => (
                <Table.Row
                  key={`${item.report_id}-${item.checkin}`}
                  onClick={() => navigate(staffPath(orgSlug, `hr-checks/${item.report_id}`))}
                >
                  <Table.Cell className="font-medium text-ink">
                    <span dir="ltr">#{item.report_number}</span>
                  </Table.Cell>
                  <Table.Cell className="text-sm text-ink-secondary">{item.entity_code || t('stats.tenant')}</Table.Cell>
                  <Table.Cell className="text-sm text-ink-secondary">{formatDate(item.closed_at)}</Table.Cell>
                  <Table.Cell>
                    <Badge size="small" variant="info">{t('queue.checkinMonths', { count: item.months, n: item.checkin })}</Badge>
                  </Table.Cell>
                  <Table.Cell className="text-sm text-ink-secondary">{formatDate(item.due_at)}</Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </Card>

      <div className="w-40">
        <Select label={t('stats.quarter')} value={quarter} onChange={(e) => setQuarter(e.target.value)}>
          {quarters.map((q) => (
            <option key={q} value={q}>{q}</option>
          ))}
        </Select>
      </div>
      <HrStatsCard quarter={quarter} />
    </div>
  );
};

export default HrChecks;
