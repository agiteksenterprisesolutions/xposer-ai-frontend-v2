// src/components/reports/ReportCard.jsx
//
// Report cards for the reporter's own screens. A reporter's case carries only
// the reporter view (XPAI-257): no priority, tags or assignee, so none is shown.
import React from 'react';
import { 
 Clock,
  MessageSquare,
  Calendar,
  Eye,
  ChevronRight
} from 'lucide-react';
import Card from '../ui/Card';
import Skeleton from '../ui/Skeleton';
import Badge, { StatusBadge } from '../ui/Badge';
import Button from '../ui/Button';
import { formatDate, truncateText } from '../../utils/formatters';
import { reportDate } from '../../utils/reports';
import { useTranslation } from 'react-i18next';

const ReportCard = ({
  report,
  onClick,
  showActions = true,
  className = '',
  compact = false,
}) => {
  const { t } = useTranslation('dashboards');
  const {
    report_number,
    title,
    description,
    status,
    status_label,
    messages_count = 0,
  } = report;

  const handleClick = () => {
    if (onClick) {
      onClick(report);
    }
  };

  if (compact) {
    return (
      <Card 
        className={`hover:shadow-lg transition-shadow duration-200 cursor-pointer ${className}`}
        onClick={handleClick}
        hover
      >
        <div className="flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-mono text-ink-muted">
                #{report_number}
              </span>
              <StatusBadge status={status} reporter label={status_label} />
            </div>
            <h4 className="text-sm font-medium text-ink truncate" dir="auto">
              {title}
            </h4>
          </div>
          <ChevronRight className="w-5 h-5 text-ink-subtle" aria-hidden="true" />
        </div>
      </Card>
    );
  }

  return (
    <Card className={`${className}`} hover>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-sm font-mono font-semibold text-accent-fg">
              #{report_number}
            </span>
            <StatusBadge status={status} reporter label={status_label} />
          </div>
          
          <h3 className="text-lg font-semibold text-ink mb-2" dir="auto">
            {title}
          </h3>
          
          <p className="text-ink-muted text-sm mb-4 line-clamp-2" dir="auto">
            {truncateText(description, 150)}
          </p>
          
          
          <div className="flex flex-wrap items-center gap-4 text-sm text-ink-muted">
            <div className="flex items-center">
              <Calendar className="w-4 h-4 me-1" />
              {formatDate(reportDate(report))}
            </div>
            
            <div className="flex items-center">
              <MessageSquare className="w-4 h-4 me-1" />
              {t('card.messages', { count: messages_count })}
            </div>
          </div>
        </div>
        
        {showActions && (
          <div className="mt-4 sm:mt-0 sm:ms-4 flex flex-col gap-2">
            <Button
              variant="secondary"
              size="small"
              onClick={handleClick}
              startIcon={Eye}
            >
              {t('card.viewDetails')}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
};

// A grid card while reports load — same card, data stubbed.
export const ReportGridCardSkeleton = () => (
  <Card className="h-full" aria-hidden="true">
    <div className="h-full flex flex-col">
      <div className="mb-4">
        <div className="flex justify-between items-start mb-2">
          <Skeleton.Badge className="w-16" />
          <Skeleton.Badge className="w-14" />
        </div>
        <Skeleton.Text size="xs" className="w-20" />
      </div>
      <Skeleton.Text className="mb-2 w-3/4" />
      <div className="mt-auto pt-4 border-t border-line-subtle">
        <Skeleton.Text size="xs" className="w-14" />
      </div>
    </div>
  </Card>
);

// Grid view variant
export const ReportGridCard = ({ report, onClick }) => {
  const { report_number, title, status, status_label } = report;

  return (
    <Card 
      className="hover:shadow-lg transition-all duration-200 cursor-pointer h-full"
      onClick={onClick}
      hover
    >
      <div className="h-full flex flex-col">
        <div className="mb-4">
          <div className="flex justify-between items-start mb-2">
            <StatusBadge status={status} reporter label={status_label} />
          </div>
          <span className="text-xs font-mono text-ink-muted">
            #{report_number}
          </span>
        </div>
        
        <h4 className="text-sm font-semibold text-ink mb-2 line-clamp-2" dir="auto">
          {title}
        </h4>
        
        <div className="mt-auto pt-4 border-t border-line-subtle">
          <div className="flex items-center text-xs text-ink-muted">
            <Clock className="w-3 h-3 me-1" />
            {formatDate(reportDate(report), 'MMM dd')}
          </div>
        </div>
      </div>
    </Card>
  );
};

// Minimal card for dashboard
export const ReportMiniCard = ({ report, onClick }) => {
  const { report_number, title, status, status_label } = report;

  return (
    <div 
      className="bg-surface rounded-lg border border-line p-3 hover:border-line-accent hover:shadow-sm transition-all duration-200 cursor-pointer"
      onClick={onClick}
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-mono text-ink-muted">
              #{report_number}
            </span>
            <StatusBadge status={status} reporter label={status_label} />
          </div>
          <h5 className="text-sm font-medium text-ink line-clamp-2" dir="auto">
            {title}
          </h5>
        </div>
      </div>
    </div>
  );
};

export default ReportCard;
