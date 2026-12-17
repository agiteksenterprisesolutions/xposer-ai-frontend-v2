// src/components/reports/EscalationPreview.jsx
//
// "Escalation route" on the case page: where routing sends this case under the
// saved escalation policy (POST /org-escalation/preview/{report}). It is the
// same decision routing made for the case — its tier, the people kept off it,
// and the managers passed over because they can't take it (XPAI-29). The
// text-only hierarchy lookup this card used before knew none of that, so it
// could name someone the case never went to.
//
// Nothing is changed; it is a dry run.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Route } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { orgEscalationAPI } from '../../api/orgEscalation';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import { describeError } from '../../utils/errors';
import { PreviewResult } from '../hierarchy/EscalationPanel';

const EscalationPreview = ({ report, hierarchyPath }) => {
  const { t } = useTranslation('cases');
  const { nameFor } = useOrgRoles();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const ref = report?.report_number || report?.id;

  const load = useCallback(async () => {
    if (!ref) return;
    setLoading(true);
    setError(null);
    try {
      setResult(await orgEscalationAPI.preview(ref));
    } catch (err) {
      setResult(null);
      setError(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [ref]);

  // Again when the case changes: a new tier or assignment can change the route.
  useEffect(() => {
    load();
  }, [load, report?.updated_at]);

  return (
    <Card>
      <Card.Header>
        <div className="flex items-start justify-between gap-2">
          <Card.Title className="flex items-center gap-2">
            <Route className="h-4 w-4 text-accent-fg" aria-hidden="true" />
            {t('escalationPreview.title')}
          </Card.Title>
          <Button
            variant="ghost"
            size="small"
            onClick={load}
            disabled={loading}
            aria-label={t('escalationPreview.refresh')}
            title={t('escalationPreview.refresh')}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>
        </div>
        <Card.Description>{t('escalationPreview.description')}</Card.Description>
      </Card.Header>
      <Card.Content className="space-y-3">
        {loading && !result && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
        {error && <Alert variant="error" title={error.summary} />}
        {result && <PreviewResult result={result} roleName={nameFor} stepsOpen note={false} />}
        {result && hierarchyPath && (
          <Link to={hierarchyPath} className="inline-block text-xs font-medium text-link hover:underline">
            {t('escalationPreview.reviewHierarchy')}
          </Link>
        )}
      </Card.Content>
    </Card>
  );
};

export default EscalationPreview;
