// src/components/settings/PendingApprovalNotice.jsx
//
// "Waiting for approval" on a protected setting (XPAI-212). Shows the pending
// change requests of the given kinds (and target, when the setting belongs to
// one rule, report type or entity), each linking to the Change requests page.
// The values on screen stay the current ones until a request is approved.
//
//   <PendingApprovalNotice kinds={['escalation_policy']} />
//   <PendingApprovalNotice kinds={['report_type']} target={reportType.id} />
import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Hourglass } from 'lucide-react';
import { usePendingChanges } from '../../store/pendingChangesStore';
import { staffPath } from '../../utils/navigation';
import { formatDate } from '../../utils/formatters';
import { changeKindLabel } from '../../utils/changeRequests';

const PendingApprovalNotice = ({ kinds, target, className = '' }) => {
  const { t } = useTranslation('admin');
  const { orgSlug } = useParams();
  const items = usePendingChanges((s) => s.items);
  const ensure = usePendingChanges((s) => s.ensure);

  useEffect(() => {
    ensure();
  }, [ensure]);

  const matching = items.filter(
    (cr) => kinds.includes(cr.kind) && (target == null || String(cr.target ?? '') === String(target)),
  );
  if (!matching.length) return null;

  return (
    <div className={`space-y-2 ${className}`}>
      {matching.map((cr) => (
        <div
          key={cr.id}
          role="status"
          className="flex items-start gap-3 rounded-xl border border-info-line bg-info-soft px-4 py-3 text-sm text-info-fg"
        >
          <Hourglass className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">{t('changeRequests.notice.title')}</p>
            <p className="mt-0.5 text-ink-secondary">
              {t('changeRequests.notice.body', {
                setting: changeKindLabel(cr),
                name: cr.requested_by?.name || t('changeRequests.someone'),
                date: formatDate(cr.requested_at),
              })}{' '}
              <Link
                to={`${staffPath(orgSlug, 'change-requests')}?id=${encodeURIComponent(cr.id)}`}
                className="font-medium text-link hover:underline"
              >
                {t('changeRequests.notice.link')}
              </Link>
            </p>
          </div>
        </div>
      ))}
    </div>
  );
};

export default PendingApprovalNotice;
