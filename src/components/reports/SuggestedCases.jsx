// src/components/reports/SuggestedCases.jsx
//
// Suggested cases (XPAI-135), inside the Linked cases card: other cases that
// name the same person, or share this case's report type and entity within 90
// days. report:manage only, because the reasons name who a case is about.
//
// - The backend sends only cases the viewer can open, so nothing here hints
//   that a hidden case exists.
// - Nothing is linked by itself: each suggestion waits for "Link as
//   duplicate", "Link as related" or "Dismiss". A dismissed one never comes
//   back for this case.
// - "Link as duplicate" marks the newer of the two cases as the duplicate of
//   the older one, so the original keeps counting in statistics.
// - The reasons come from the backend in English, like other reasons.
// - An older backend without the endpoint (404) just shows nothing.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Copy, Link2, Sparkles, X } from 'lucide-react';
import { toast } from 'react-toastify';
import Badge, { StatusBadge } from '../ui/Badge';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { casePath } from '../../utils/navigation';
import { parseServerDate } from '../../utils/formatters';

const KNOWN_ERRORS = ['self_link', 'link_exists', 'already_duplicate', 'duplicate_of_duplicate', 'has_duplicates'];

/** One suggestion in a single shape, whatever the backend nests where. */
const normalise = (item) => {
  const other = item?.case || item?.report || item || {};
  const reasons = Array.isArray(item?.reasons)
    ? item.reasons.map((r) => (typeof r === 'string' ? r : r?.text || r?.message || r?.reason || '')).filter(Boolean)
    : typeof item?.reason === 'string'
      ? [item.reason]
      : [];
  return {
    id: other.id ?? item?.report_id ?? item?.case_id,
    number: other.report_number ?? item?.report_number,
    title: other.title,
    status: other.status,
    createdAt: other.created_at ?? other.submitted_at ?? null,
    duplicate: (item?.label || item?.kind) === 'possible_duplicate',
    reasons,
  };
};

const time = (value) => parseServerDate(value)?.getTime() ?? null;

// "#123" kept left-to-right inside an Arabic sentence.
const caseNo = (number) => `\u2066#${number}\u2069`;

const SuggestedCases = ({ report, orgSlug, onLinked }) => {
  const { t } = useTranslation('cases');
  const [items, setItems] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(null); // `${id}:${action}`
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    reportsAPI
      .listSuggestions(report.id)
      .then((list) => setItems(list.map(normalise).filter((s) => s.id)))
      .catch((err) => {
        // Not there yet, or not this viewer's to see: no panel.
        if ([403, 404].includes(err?.response?.status)) setHidden(true);
        else setError(describeError(err).summary);
      });
  }, [report.id]);
  useEffect(load, [load]);

  const link = async (s, type) => {
    setBusy(`${s.id}:${type}`);
    setError(null);
    try {
      // A duplicate is the newer of the two cases.
      const thisTime = time(report.created_at);
      const otherTime = time(s.createdAt);
      const otherIsNewer = type === 'duplicate_of' && thisTime !== null && otherTime !== null && otherTime > thisTime;
      if (otherIsNewer) await reportsAPI.addLink(s.id, { to: report.id, type });
      else await reportsAPI.addLink(report.id, { to: s.id, type });
      toast.success(t('links.added'));
      setItems((list) => list?.filter((x) => x.id !== s.id) || list);
      onLinked?.();
    } catch (err) {
      const { code, summary } = describeError(err);
      setError(KNOWN_ERRORS.includes(code) ? t(`links.errors.${code}`) : summary);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = async (s) => {
    setBusy(`${s.id}:dismiss`);
    setError(null);
    try {
      await reportsAPI.dismissSuggestion(report.id, s.id);
      setItems((list) => list?.filter((x) => x.id !== s.id) || list);
      toast.success(t('links.suggest.dismissed', { number: caseNo(s.number) }));
    } catch (err) {
      setError(describeError(err).summary);
    } finally {
      setBusy(null);
    }
  };

  if (hidden || (items && items.length === 0 && !error)) return null;
  if (!items && !error) return null;

  const newerOf = (s) => {
    const a = time(report.created_at);
    const b = time(s.createdAt);
    return a !== null && b !== null && b > a ? s.number : report.report_number;
  };
  const olderOf = (s) => (newerOf(s) === s.number ? report.report_number : s.number);

  return (
    <section aria-labelledby="suggested-cases-title" className="space-y-2 border-t border-line-subtle pt-3">
      <h3 id="suggested-cases-title" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Sparkles className="h-4 w-4 text-accent-fg" aria-hidden="true" />
        {t('links.suggest.title')}
      </h3>
      <p className="text-xs text-ink-muted">{t('links.suggest.intro')}</p>
      {error && <Alert variant="error">{error}</Alert>}
      <ul className="space-y-2">
        {(items || []).map((s) => (
          <li key={s.id} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link to={casePath(orgSlug, s.id)} className="font-medium text-link underline-offset-4 hover:underline">
                    <span dir="ltr">#{s.number}</span>
                  </Link>
                  <Badge variant={s.duplicate ? 'warning' : 'default'} size="small">
                    {t(s.duplicate ? 'links.suggest.possibleDuplicate' : 'links.suggest.related')}
                  </Badge>
                </div>
                {s.title && <p className="truncate text-sm text-ink-secondary" dir="auto">{s.title}</p>}
              </div>
              {s.status && <StatusBadge status={s.status} />}
            </div>
            {s.reasons.length > 0 && (
              <ul className="list-disc space-y-0.5 ps-5 text-sm text-ink-muted">
                {s.reasons.map((reason) => (
                  <li key={reason} dir="auto">{reason}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                size="small"
                variant={s.duplicate ? 'primary' : 'secondary'}
                startIcon={Copy}
                onClick={() => link(s, 'duplicate_of')}
                isLoading={busy === `${s.id}:duplicate_of`}
                disabled={Boolean(busy)}
                aria-describedby={`suggest-dup-${s.id}`}
              >
                {t('links.suggest.linkDuplicate')}
              </Button>
              <Button
                size="small"
                variant={s.duplicate ? 'secondary' : 'primary'}
                startIcon={Link2}
                onClick={() => link(s, 'related')}
                isLoading={busy === `${s.id}:related`}
                disabled={Boolean(busy)}
              >
                {t('links.suggest.linkRelated')}
              </Button>
              <Button
                size="small"
                variant="ghost"
                startIcon={X}
                onClick={() => dismiss(s)}
                isLoading={busy === `${s.id}:dismiss`}
                disabled={Boolean(busy)}
                aria-label={t('links.suggest.dismissLabel', { number: caseNo(s.number) })}
              >
                {t('links.suggest.dismiss')}
              </Button>
            </div>
            <p id={`suggest-dup-${s.id}`} className="text-xs text-ink-subtle">
              {t('links.suggest.duplicateHint', { newer: caseNo(newerOf(s)), older: caseNo(olderOf(s)) })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default SuggestedCases;
