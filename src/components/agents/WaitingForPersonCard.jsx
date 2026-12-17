// src/components/agents/WaitingForPersonCard.jsx
//
// "Waiting for a person": workflow runs paused at a step a person handles
// (status awaiting_human in GET /agent-runs). The run carries on when someone
// in that role acts on the case, so these are cases nobody should forget
// (XPAI-40). Shown on the dashboards to anyone who can read agent runs, and
// only when something is waiting.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PauseCircle } from 'lucide-react';
import Card from '../ui/Card';
import { agentRunsAPI } from '../../api';
import { useCan } from '../../hooks/useCan';
import { useAuthStore } from '../../store/authStore';
import { ACCESS, PERM } from '../../utils/permissions';
import { casePath, staffPath } from '../../utils/navigation';
import { formatRelativeTime } from '../../utils/formatters';

const SHOWN = 5;

const WaitingForPersonCard = ({ className = '' }) => {
  const { t } = useTranslation('dashboards');
  const can = useCan();
  const canRead = can(PERM.agentRead);
  const canOpenCases = can(ACCESS.caseReports);
  const orgSlug = useAuthStore((state) => state.user?.organization_slug);
  const [runs, setRuns] = useState([]);

  useEffect(() => {
    if (!canRead) return undefined;
    let cancelled = false;
    agentRunsAPI
      .listRuns(200, { quiet: true })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.items || [];
        setRuns(list.filter((run) => run.status === 'awaiting_human'));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canRead]);

  if (!canRead || runs.length === 0) return null;

  return (
    <Card className={className}>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <PauseCircle className="h-4 w-4 text-warning-fg" aria-hidden="true" />
          {t('waiting.title', { count: runs.length })}
        </Card.Title>
        <Card.Description>{t('waiting.description')}</Card.Description>
      </Card.Header>
      <Card.Content>
        <ul className="divide-y divide-line-subtle">
          {runs.slice(0, SHOWN).map((run) => {
            const label = (
              <>
                <span className="block truncate text-sm font-medium text-ink" dir="auto">{run.title || `#${run.report_number}`}</span>
                <span className="block text-xs text-ink-muted">
                  <span className="font-mono">#{run.report_number}</span>
                  {run.workflow?.name && <> · <span dir="auto">{run.workflow.name}</span></>}
                  {run.created_at && <> · {formatRelativeTime(run.created_at)}</>}
                </span>
              </>
            );
            return (
              <li key={run.report_id} className="py-2.5">
                {canOpenCases && orgSlug ? (
                  <Link to={casePath(orgSlug, run.report_id)} className="block rounded-md hover:bg-hover focus-visible:outline-2">
                    {label}
                  </Link>
                ) : (
                  label
                )}
              </li>
            );
          })}
        </ul>
        {orgSlug && (
          <Link to={staffPath(orgSlug, 'agent-runs')} className="mt-2 inline-block text-sm font-medium text-link hover:underline">
            {runs.length > SHOWN ? t('waiting.seeAll', { count: runs.length }) : t('waiting.openActivity')}
          </Link>
        )}
      </Card.Content>
    </Card>
  );
};

export default WaitingForPersonCard;
