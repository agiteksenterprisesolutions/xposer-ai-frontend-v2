// src/components/forms/AnonymityCoach.jsx
//
// The anonymity coach (XPAI-132, ANONYMITY_COACH.md). Before an anonymous
// reporter submits, the server points out phrases in their own free text that
// could identify them ("as the only night-shift nurse on ward 3"), each with a
// reason. The reporter decides: edit the answer, or ignore the warning.
//
//   - Advisory only. Submitting is never blocked, and a failed check shows
//     nothing rather than an error.
//   - One check per set of texts, not per keystroke. Editing an answer and
//     coming back to the review checks the new text.
//   - Shows nothing when the server says the coach doesn't run (`enabled:
//     false`: not anonymous, the plain form, or AI off for reporters).
//   - The check runs in-region and nothing about it is stored or logged.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, PenLine, ShieldAlert } from 'lucide-react';
import Button from '../ui/Button';
import { reportsAPI } from '../../api/reports';
import { contentLang } from '../../utils/contentLang';

const CONTEXT = 60;

/** The phrase with a little of the text around it, cut at word boundaries. */
const snippet = (text, start, end) => {
  let from = Math.max(0, start - CONTEXT);
  let to = Math.min(text.length, end + CONTEXT);
  if (from > 0) {
    const space = text.indexOf(' ', from);
    if (space !== -1 && space < start) from = space + 1;
  }
  if (to < text.length) {
    const space = text.lastIndexOf(' ', to);
    if (space > end) to = space;
  }
  return {
    lead: from > 0,
    before: text.slice(from, start),
    phrase: text.slice(start, end),
    after: text.slice(end, to),
    tail: to < text.length,
  };
};

const keyOf = (w) => `${w.field}:${w.start}:${w.end}:${w.phrase}`;

/**
 * Props:
 *   reportNumber, password   – the draft and, for anonymous reporters, its password
 *   texts                    – { questionName: text } as the answers stand now
 *   labels                   – { questionName: question label }
 *   anonymityElection        – the identity answer, when the reporter chose one
 *   onEdit(questionName)     – take the reporter to that answer
 */
const AnonymityCoach = ({ reportNumber, password = null, texts, labels = {}, anonymityElection = null, onEdit }) => {
  const { t, i18n } = useTranslation('form');
  const [warnings, setWarnings] = useState(null);
  const [checking, setChecking] = useState(false);
  const [ignored, setIgnored] = useState(() => new Set());
  const lastChecked = useRef(null);

  const lang = (i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar') ? 'ar' : 'en';
  // Stable identity of what would be sent, so an unchanged review doesn't re-check.
  const signature = useMemo(() => JSON.stringify([reportNumber, lang, texts]), [reportNumber, lang, texts]);
  const hasText = useMemo(() => Object.values(texts || {}).some((v) => typeof v === 'string' && v.trim()), [texts]);

  useEffect(() => {
    if (!reportNumber || !hasText) {
      setWarnings(null);
      return undefined;
    }
    if (lastChecked.current === signature) return undefined;
    let cancelled = false;
    setChecking(true);
    reportsAPI
      .anonymityCheck(reportNumber, { texts, lang, password, anonymityElection })
      .then((result) => {
        if (cancelled) return;
        lastChecked.current = signature;
        setWarnings(result?.enabled && Array.isArray(result.warnings) ? result.warnings : []);
        setIgnored(new Set());
      })
      // Advisory: a check that fails simply shows nothing.
      .catch(() => !cancelled && setWarnings([]))
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
    // `texts` is covered by `signature`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, hasText, password, anonymityElection]);

  const shown = (warnings || []).filter((w) => typeof texts?.[w.field] === 'string' && !ignored.has(keyOf(w)));

  if (checking) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('coach.checking')}
      </p>
    );
  }
  if (!warnings?.length) return null;

  return (
    <section aria-labelledby="coach-title" className="space-y-3 rounded-xl border border-warning-line bg-warning-soft p-4">
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning-fg" aria-hidden="true" />
        <div className="space-y-1">
          <h3 id="coach-title" className="font-semibold text-ink">
            {t('coach.title')}
          </h3>
          <p className="text-sm text-ink-secondary">{t('coach.intro')}</p>
          <p className="text-xs text-ink-muted">{t('coach.privacy')}</p>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-secondary" role="status">
          {t('coach.allIgnored')}
          <Button type="button" variant="ghost" size="small" onClick={() => setIgnored(new Set())}>
            {t('coach.showAgain')}
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((w) => {
            const text = texts[w.field];
            const valid = Number.isInteger(w.start) && Number.isInteger(w.end) && w.end > w.start && w.end <= text.length;
            const part = valid ? snippet(text, w.start, w.end) : null;
            const label = labels[w.field];
            return (
              <li key={keyOf(w)} className="space-y-2 rounded-lg bg-surface p-3">
                {label && (
                  <p className="text-xs font-medium text-ink-muted">
                    <bdi lang={contentLang(label)}>{label}</bdi>
                  </p>
                )}
                <p className="text-sm text-ink" dir="auto" lang={contentLang(text)}>
                  {part ? (
                    <>
                      {part.lead && '… '}
                      {part.before}
                      <mark className="rounded bg-warning-soft px-0.5 font-medium text-ink underline decoration-warning-fg decoration-2 underline-offset-2">
                        {part.phrase}
                      </mark>
                      {part.after}
                      {part.tail && ' …'}
                    </>
                  ) : (
                    <mark className="rounded bg-warning-soft px-0.5 font-medium text-ink">{w.phrase}</mark>
                  )}
                </p>
                {w.reason && (
                  <p className="text-sm text-ink-secondary" dir="auto">
                    {w.reason}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="small"
                    startIcon={PenLine}
                    onClick={() => onEdit?.(w.field)}
                    aria-label={t('coach.editPhrase', { phrase: w.phrase })}
                  >
                    {t('coach.edit')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="small"
                    startIcon={EyeOff}
                    onClick={() => setIgnored((s) => new Set(s).add(keyOf(w)))}
                    aria-label={t('coach.ignorePhrase', { phrase: w.phrase })}
                  >
                    {t('coach.ignore')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default AnonymityCoach;
