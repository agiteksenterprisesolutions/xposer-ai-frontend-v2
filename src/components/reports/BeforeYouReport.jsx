// src/components/reports/BeforeYouReport.jsx
//
// "Before you report" (XPAI-114). Shown before every report: before the
// report-type picker and before the AI assistant. The text comes from
// GET /organizations/by-slug/{slug}/before-you-report and is rendered as
// sent, in order; `key` only picks an icon. The reporter ticks the
// acknowledgement and continues; the page's content_hash goes into page
// memory (store/reportAckStore) and is sent on POST /reports/init.
//
// Loads nothing from third parties: the text is ours, the icons are bundled.
//
//   <BeforeYouReport slug="acme" onContinue={() => …} notice={…} />
//
// The API text can be in a different language from the interface, so each
// card takes its direction from its own text (dir="auto"), bullets included.
//
// `notice` is shown above the page, e.g. after a 409 ack_outdated ("the page
// changed, please read it again"). `compact` fits the chat panel.
//
// The AI notice (XPAI-143) is written here from the page's `ai` facts:
// features in use, where processing happens and whether reports train models
// (a line is left out while its fact is null). The `ai` block is part of
// content_hash. When `plain_form_available`, the reporter picks between
// continuing with AI and the form without AI; the choice goes into the ack
// store and from there onto POST /reports/init (ai_opt_out), and
// onContinue(hash, { aiOptOut }) tells the host which way to go.
import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  ClipboardCheck,
  Info,
  Lock,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { reportsAPI } from '../../api/reports';
import { useReportAckStore } from '../../store/reportAckStore';
import Button from '../ui/Button';
import Skeleton from '../ui/Skeleton';
import { contentLang } from '../../utils/contentLang';

const ICONS = {
  clarify_concern: ClipboardCheck,
  internal_resolution: Users,
  protect_confidentiality: Lock,
  understand_policy: BookOpen,
  personal_safety: ShieldAlert,
};

const BeforeYouReport = ({ slug, onContinue, onBack, notice = null, compact = false }) => {
  const { t } = useTranslation('submit');
  const acknowledge = useReportAckStore((s) => s.acknowledge);
  const [page, setPage] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [ticked, setTicked] = useState(false);
  const checkboxId = useId();
  const titleId = useId();

  const load = useCallback(async () => {
    setStatus('loading');
    setTicked(false);
    try {
      setPage(await reportsAPI.getBeforeYouReport(slug));
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [slug]);

  // Reloaded whenever a notice arrives too: after a 409 the text may have changed.
  useEffect(() => {
    if (slug) load();
  }, [slug, load, notice]);

  const ai = page?.ai && typeof page.ai === 'object' ? page.ai : null;
  const offerPlainForm = Boolean(ai?.plain_form_available);

  const handleContinue = (aiOptOut = false) => {
    if (!ticked || !page?.content_hash) return;
    acknowledge(page.content_hash, slug, { aiOptOut });
    onContinue?.(page.content_hash, { aiOptOut });
  };

  const sectionGap = compact ? 'gap-4' : 'gap-6';
  const headingSize = compact ? 'text-lg' : 'text-2xl sm:text-3xl';
  const pageName = t('anonymous.seo.before');
  const showOwnTitle = Boolean(page?.title) && page.title.trim().toLowerCase() !== pageName.trim().toLowerCase();

  return (
    <section
      aria-labelledby={titleId}
      className={compact ? 'flex flex-col gap-4 text-start' : 'mx-auto w-full max-w-3xl flex flex-col gap-6 text-start'}
    >
      {notice && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-warning-fg">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p dir="auto" lang={typeof notice === 'string' ? contentLang(notice) : undefined}>{notice}</p>
        </div>
      )}

      {status === 'loading' && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-live="polite">
          <span className="sr-only">{t('beforeYouReport.loading')}</span>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {status === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm text-danger-fg">
          <h2 id={titleId} className="font-semibold">{t('beforeYouReport.loadFailedTitle')}</h2>
          <p>{t('beforeYouReport.loadFailedBody')}</p>
          <Button variant="secondary" size="small" onClick={load}>{t('common:actions.retry')}</Button>
        </div>
      )}

      {status === 'ready' && page && (
        <>
          {compact ? (
            <header dir="auto" lang={contentLang(page.title)} className="flex flex-col gap-2">
              <h2 id={titleId} className={`${headingSize} font-bold text-ink`}>{page.title}</h2>
              {page.intro && <p className="text-ink-secondary leading-relaxed">{page.intro}</p>}
            </header>
          ) : (
            // As a page, the visible <h1> is in the interface language (XPAI-229).
            // The organization's own title, which can be in another language,
            // follows it when it says something different.
            <header className="flex flex-col gap-2">
              <h1 id={titleId} className={`${headingSize} font-bold text-ink tracking-[-0.02em]`}>{pageName}</h1>
              {showOwnTitle && <h2 dir="auto" lang={contentLang(page.title)} className="text-lg font-semibold text-ink">{page.title}</h2>}
              {page.intro && <p dir="auto" lang={contentLang(page.intro)} className="text-ink-secondary leading-relaxed">{page.intro}</p>}
            </header>
          )}

          <ol className={`flex flex-col ${sectionGap}`}>
            {(page.sections || []).map((section, index) => {
              const Icon = ICONS[section.key] || Info;
              return (
                <li key={section.key || index} dir="auto" lang={contentLang(section.heading)} className="flex gap-3 rounded-xl border border-line bg-surface p-4">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-fg">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-ink">{section.heading}</h3>
                    {section.points?.length > 0 && (
                      <ul className="mt-2 flex list-disc flex-col gap-1.5 ps-5 text-sm text-ink-secondary leading-relaxed marker:text-ink-subtle">
                        {section.points.map((point, i) => (
                          <li key={i}>{point}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {ai && <AiNotice ai={ai} compact={compact} />}

          <div className="flex flex-col gap-4 border-t border-line pt-4">
            <label htmlFor={checkboxId} className="flex cursor-pointer items-start gap-3 text-sm font-medium text-ink">
              <input
                id={checkboxId}
                type="checkbox"
                checked={ticked}
                onChange={(e) => setTicked(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[var(--xp-accent)]"
              />
              <span dir="auto" lang={contentLang(page.acknowledgement)}>{page.acknowledgement}</span>
            </label>
            <div className={`flex gap-3 ${compact ? 'flex-col-reverse' : 'flex-col-reverse sm:flex-row sm:justify-end'}`}>
              {onBack && (
                <Button variant="secondary" onClick={onBack} fullWidth={compact}>
                  {t('common:actions.back')}
                </Button>
              )}
              {offerPlainForm && (
                <Button variant="secondary" onClick={() => handleContinue(true)} disabled={!ticked} fullWidth={compact}>
                  {t('beforeYouReport.ai.withoutAi')}
                </Button>
              )}
              <Button onClick={() => handleContinue(false)} disabled={!ticked} fullWidth={compact}>
                {offerPlainForm ? t(compact ? 'beforeYouReport.ai.withAssistant' : 'beforeYouReport.ai.withAi') : t('beforeYouReport.continue')}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};

/** The AI notice, from the page's facts; a null fact is left out. */
const AiNotice = ({ ai, compact }) => {
  const { t } = useTranslation('submit');
  const features = Array.isArray(ai.features) ? ai.features : [];
  const lines = [
    ...features.map((f) => t(`beforeYouReport.ai.feature.${f}`, { defaultValue: '' })).filter(Boolean),
    ai.processing_location ? t('beforeYouReport.ai.location', { location: ai.processing_location }) : null,
    ai.trains_on_your_data === false ? t('beforeYouReport.ai.noTraining') : null,
    ai.trains_on_your_data === true ? t('beforeYouReport.ai.training') : null,
    ai.plain_form_available ? t('beforeYouReport.ai.plainForm') : null,
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <section
      aria-labelledby="byr-ai-title"
      className={`flex gap-3 rounded-xl border border-info-line bg-info-soft ${compact ? 'p-3' : 'p-4'}`}
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-info-fg">
        <Bot className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 id="byr-ai-title" className="font-semibold text-ink">{t('beforeYouReport.ai.title')}</h3>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 ps-5 text-sm text-ink-secondary leading-relaxed marker:text-ink-subtle">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </section>
  );
};

export default BeforeYouReport;
