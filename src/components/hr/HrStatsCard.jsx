// src/components/hr/HrStatsCard.jsx
//
// HR detriment checks per entity for one quarter (XPAI-131,
// GET /hr-checks/stats): due, completed, with a concern, completion rate.
// Counts only. A null count is hidden because it's below `suppressed_below`.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck } from 'lucide-react';
import Card from '../ui/Card';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { hrChecksAPI } from '../../api/hrChecks';
import { localized } from '../../api/jurisdiction';
import { describeError } from '../../utils/errors';
import { intlLocale } from '../../utils/locale';

const HrStatsCard = ({ quarter }) => {
  const { t } = useTranslation('hr');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    hrChecksAPI
      .stats(quarter)
      .then((d) => live && setData(d))
      .catch((err) => live && setError(describeError(err).summary));
    return () => {
      live = false;
    };
  }, [quarter]);

  const below = data?.suppressed_below;
  const count = (value) => (value == null ? <span title={t('stats.hiddenTitle', { n: below })}>{t('stats.hidden', { n: below })}</span> : value);
  const rate = (value) =>
    value == null ? '—' : new Intl.NumberFormat(intlLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(value);
  const rows = data?.by_entity || [];

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          {t('stats.title')}
        </Card.Title>
        <Card.Description>{t('stats.description', { quarter: data?.quarter || quarter })}</Card.Description>
      </Card.Header>
      <Card.Content>
        {error && <Alert variant="error">{error}</Alert>}
        {!data && !error && <Skeleton className="h-24 w-full" />}
        {data && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{t('stats.caption', { quarter: data.quarter || quarter })}</caption>
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  <th scope="col" className="py-2 pe-3 text-start font-medium">{t('stats.entity')}</th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">{t('stats.due')}</th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">{t('stats.completed')}</th>
                  <th scope="col" className="py-2 pe-3 text-end font-medium">{t('stats.concern')}</th>
                  <th scope="col" className="py-2 text-end font-medium">{t('stats.rate')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.entity_code || 'tenant'} className="border-b border-line-subtle">
                    <th scope="row" className="py-2 pe-3 text-start font-normal text-ink" dir="auto">
                      {row.entity_code ? localized(row.name) || row.entity_code : t('stats.tenant')}
                    </th>
                    <td className="py-2 pe-3 text-end tabular-nums text-ink-secondary">{count(row.due)}</td>
                    <td className="py-2 pe-3 text-end tabular-nums text-ink-secondary">{count(row.completed)}</td>
                    <td className="py-2 pe-3 text-end tabular-nums text-ink-secondary">{count(row.concern)}</td>
                    <td className="py-2 text-end tabular-nums text-ink-secondary">{rate(row.completion_rate)}</td>
                  </tr>
                ))}
                {data.total && (
                  <tr className="font-semibold text-ink">
                    <th scope="row" className="py-2 pe-3 text-start">{t('stats.total')}</th>
                    <td className="py-2 pe-3 text-end tabular-nums">{count(data.total.due)}</td>
                    <td className="py-2 pe-3 text-end tabular-nums">{count(data.total.completed)}</td>
                    <td className="py-2 pe-3 text-end tabular-nums">{count(data.total.concern)}</td>
                    <td className="py-2 text-end tabular-nums">{rate(data.total.completion_rate)}</td>
                  </tr>
                )}
              </tbody>
            </table>
            {rows.length === 0 && <p className="mt-2 text-sm text-ink-muted">{t('stats.none')}</p>}
            {below != null && <p className="mt-2 text-xs text-ink-muted">{t('stats.note', { n: below })}</p>}
          </div>
        )}
      </Card.Content>
    </Card>
  );
};

export default HrStatsCard;
