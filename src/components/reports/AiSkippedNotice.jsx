// src/components/reports/AiSkippedNotice.jsx
//
// The AI steps that didn't run on a case, and why (XPAI-142): the report's
// `ai_skipped: [{ feature, reason, level, at }]`, one entry per feature. A
// skipped `triage` means no AI summary and no agents, so this stands in for
// the summary panel.
import { useTranslation } from 'react-i18next';
import { Bot } from 'lucide-react';
import { aiFeatureLabel, aiLevelLabel } from '../../utils/aiSwitches';
import { formatWhen } from './CaseGovernance';

const AiSkippedNotice = ({ skipped }) => {
  const { t } = useTranslation('cases');
  if (!skipped?.length) return null;
  return (
    <section aria-label={t('aiSkipped.title')} className="rounded-xl border border-line bg-sunken p-4">
      <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Bot className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        {t('aiSkipped.title')}
      </h4>
      <ul className="mt-2 space-y-1 text-sm text-ink-secondary">
        {skipped.map((s, i) => (
          <li key={`${s.feature}-${i}`}>
            {t('aiSkipped.item', {
              feature: aiFeatureLabel(s.feature),
              reason: s.level ? aiLevelLabel(s.level) : s.reason || t('aiSkipped.noReason'),
            })}
            {s.at && <span className="ms-1 text-xs text-ink-muted">· {formatWhen(s.at)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default AiSkippedNotice;
