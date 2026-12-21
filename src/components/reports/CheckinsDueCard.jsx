// src/components/reports/CheckinsDueCard.jsx
//
// "Check-ins due" (XPAI-130): check-ins with reporters that have fallen due
// and haven't been sent, on the cases the viewer can open. Until case tasks
// exist (XPAI-162) this list and a reminder email are how the owner hears.
// report:manage only; draws nothing when there's nothing due.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock } from 'lucide-react';
import { Link } from 'react-router-dom';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import { reportsAPI } from '../../api/reports';
import { formatWhen } from './CaseGovernance';

/**
 * Props:
 *   casePath(id) – link to a case
 *   mineOnly     – only check-ins on cases assigned to the viewer
 */
const CheckinsDueCard = ({ casePath, mineOnly = false }) => {
  const { t } = useTranslation('cases');
  const [items, setItems] = useState([]);

  useEffect(() => {
    let cancelled = false;
    reportsAPI
      .getCheckinsDue()
      .then((data) => !cancelled && setItems(Array.isArray(data) ? data : data?.items || []))
      .catch(() => {}); // a side list: the page works without it
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = mineOnly ? items.filter((i) => i.assigned_to_me) : items;
  if (!shown.length) return null;

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-warning-fg" aria-hidden="true" />
          {t('checkins.due.title', { count: shown.length })}
        </Card.Title>
        <Card.Description>{t('checkins.due.intro')}</Card.Description>
      </Card.Header>
      <Card.Content>
        <ul className="divide-y divide-line">
          {shown.map((i) => (
            <li key={`${i.report_id}-${i.n}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <Link to={casePath(i.report_id)} className="font-medium text-link hover:underline">
                {t('checkins.due.case', { number: i.report_number || i.report_id })}
              </Link>
              <span className="flex flex-wrap items-center gap-2 text-ink-muted">
                {t('checkins.item', { count: i.months, n: i.n })}
                <span>· {t('checkins.dueOn', { date: formatWhen(i.due_at, { time: false }) })}</span>
                {!mineOnly && i.assigned_to_me && <Badge size="small" variant="info">{t('checkins.due.yours')}</Badge>}
              </span>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card>
  );
};

export default CheckinsDueCard;
