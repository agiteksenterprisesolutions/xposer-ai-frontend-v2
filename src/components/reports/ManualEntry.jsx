// src/components/reports/ManualEntry.jsx
//
// On a case typed in by staff (XPAI-119, MANUAL_ENTRY.md §3): who logged it,
// from which channel, and when it was received (the date its SLA clocks run
// from). For a named reporter, their name, email and phone from
// `manual_reporter`: encrypted, and masked ("••••") for anyone without
// report:read_sensitive, exactly like sensitive answers.
import { useTranslation } from 'react-i18next';
import { Inbox, UserRound } from 'lucide-react';
import { MaskedValue, formatWhen, maskedKeys } from './CaseGovernance';

const isMaskedText = (value) => typeof value === 'string' && value.startsWith('••');

const ManualEntry = ({ report }) => {
  const { t } = useTranslation('cases');
  const entry = report?.manual_entry;
  if (!entry) return null;

  const who = entry.entered_by_name || entry.entered_by?.name || entry.entered_by?.username || t('manual.case.someone');
  const channel = t(`ops.channel.${report.channel}`, { defaultValue: report.channel || '' });
  const values = {
    name: who,
    channel,
    entered: formatWhen(entry.entered_at, { time: false }),
    received: formatWhen(entry.received_at || report.submitted_at, { time: false }),
  };
  const reporter = report.manual_reporter;
  const masked = maskedKeys(report);
  const field = (key) => {
    const value = reporter?.[key];
    if (!value) return null;
    const hidden = isMaskedText(value) || masked.has(`manual_reporter.${key}`) || masked.has('manual_reporter');
    return hidden ? <MaskedValue value={value} /> : value;
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase text-ink-muted">{t('manual.case.heading')}</p>
      <p className="flex items-start gap-1.5 text-sm text-ink-secondary">
        <Inbox className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
        <span>{values.entered ? t('manual.case.loggedBy', values) : t('manual.case.loggedByNoDate', values)}</span>
      </p>
      <p className="text-xs text-ink-muted">
        {entry.follow_up_code ? t('manual.case.hasCode') : t('manual.case.noCode')}
      </p>
      {reporter && (reporter.name || reporter.email || reporter.phone) && (
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase text-ink-muted">{t('manual.case.reporter')}</p>
          {reporter.name && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
              <UserRound className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
              <span dir="auto">{field('name')}</span>
            </p>
          )}
          {reporter.email && (
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <span>{t('manual.case.email')}</span>
              <span dir="ltr">{field('email')}</span>
            </p>
          )}
          {reporter.phone && (
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <span>{t('manual.case.phone')}</span>
              <span dir="ltr">{field('phone')}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default ManualEntry;
