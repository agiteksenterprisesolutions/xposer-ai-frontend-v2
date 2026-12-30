// src/components/reports/BulkActionModal.jsx
//
// Assign or acknowledge many cases at once (XPAI-220): POST /reports/bulk.
// Each case is checked exactly as the single action would check it and
// succeeds or fails on its own, so the dialog ends on a result: how many
// went through, and each refusal with its reason.
//
//   assign       pick one person; report:manage + report:read_all
//   acknowledge  posts the acknowledgement to each reporter, from the
//                caller, and stops the acknowledgement clock. The dialog
//                shows the real text first (POST /reports/bulk/acknowledge-
//                preview): each case's template, in the case's language, and
//                the cases that would be skipped, with the reason. No
//                wording of our own stands in for the message.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, MinusCircle, Search, XCircle } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Input from '../ui/Input';
import Skeleton from '../ui/Skeleton';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { intlLocale } from '../../utils/locale';

const KNOWN_CODES = [
  'not_found', 'disposed', 'already_assigned', 'not_cleared', 'excluded', 'assignee_out_of_scope',
  'more_access', 'is_reporter', 'other_organization', 'not_submitted', 'already_acknowledged', 'message_failed',
];

/**
 * Props:
 *   isOpen, onClose
 *   action      – 'assign' | 'acknowledge'
 *   cases       – [{ id, report_number }]
 *   assignees   – people who can take cases (assign only): [{ id, full_name, username, role }]
 *   nameFor     – role code → role name
 *   onDone(result) – after the request, whatever the outcome per case
 */
/** A language code as a name in the reader's language: "ar" → "Arabic". */
const languageName = (code) => {
  if (!code) return null;
  try {
    return new Intl.DisplayNames([intlLocale()], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
};

const BulkActionModal = ({ isOpen, onClose, action, cases, assignees = [], nameFor = (c) => c, onDone }) => {
  const { t } = useTranslation('cases');
  // The acknowledgement preview: what each reporter would get, and the cases that would be skipped.
  const [preview, setPreview] = useState({ status: 'idle', items: [], skipped: [], error: null });
  const [assigneeId, setAssigneeId] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  // The cases this run was for: the caller's selection changes once it's done.
  const [ran, setRan] = useState(null);

  const people = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? assignees.filter((p) => `${p.full_name || ''} ${p.username || ''} ${p.email || ''}`.toLowerCase().includes(q))
      : assignees;
  }, [assignees, query]);

  const caseKey = cases.map((c) => c.id).join(',');
  const loadPreview = useCallback(async () => {
    setPreview({ status: 'loading', items: [], skipped: [], error: null });
    try {
      const data = await reportsAPI.acknowledgePreview(cases.map((c) => c.id));
      setPreview({
        status: 'ready',
        items: Array.isArray(data?.items) ? data.items.filter(Boolean) : [],
        skipped: Array.isArray(data?.skipped) ? data.skipped.filter(Boolean) : [],
        error: null,
      });
    } catch (err) {
      setPreview({ status: 'error', items: [], skipped: [], error: describeError(err).summary });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the selection changes
  }, [caseKey]);

  useEffect(() => {
    if (isOpen && action === 'acknowledge' && !result && cases.length) loadPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening / selection
  }, [isOpen, action, caseKey]);

  // The cases that will really be acknowledged: those the preview lists, once it has loaded.
  const toAcknowledge = action === 'acknowledge' && preview.status === 'ready' ? preview.items : cases;

  const close = () => {
    if (busy) return;
    setPreview({ status: 'idle', items: [], skipped: [], error: null });
    setAssigneeId('');
    setQuery('');
    setError(null);
    setResult(null);
    setRan(null);
    onClose();
  };

  const run = async () => {
    if (action === 'assign' && !assigneeId) return setError(t('bulk.pickPerson'));
    setBusy(true);
    setError(null);
    const targets = action === 'acknowledge' ? toAcknowledge : cases;
    setRan(cases);
    try {
      const res = await reportsAPI.bulkAction({ action, caseIds: targets.map((c) => c.id), assigneeId: action === 'assign' ? assigneeId : null });
      setResult(res);
      onDone?.(res);
    } catch (err) {
      const { code, summary } = describeError(err);
      setError(code === 'assign_not_allowed' ? t('bulk.errors.assign_not_allowed') : summary);
    } finally {
      setBusy(false);
    }
  };

  const shownCases = ran || cases;
  const numberOf = (id) => shownCases.find((c) => String(c.id) === String(id))?.report_number;
  const failureText = (f) => (KNOWN_CODES.includes(f.code) ? t(`bulk.codes.${f.code}`) : f.message || f.code);
  const chosen = assignees.find((p) => String(p.id) === String(assigneeId));
  const title = t(`bulk.${action}.title`, { count: shownCases.length });

  const footer = result ? (
    <div className="flex justify-end">
      <Button onClick={close}>{t('common:actions.close')}</Button>
    </div>
  ) : (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="secondary" onClick={close} disabled={busy}>
        {t('common:actions.cancel')}
      </Button>
      <Button
        onClick={run}
        isLoading={busy}
        disabled={
          (action === 'assign' && !assigneeId) ||
          (action === 'acknowledge' && (preview.status === 'loading' || toAcknowledge.length === 0))
        }
      >
        {action === 'assign'
          ? chosen
            ? t('bulk.assign.confirmTo', { count: cases.length, name: chosen.full_name || chosen.username })
            : t('bulk.assign.confirm', { count: cases.length })
          : t('bulk.acknowledge.confirm', { count: toAcknowledge.length })}
      </Button>
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={close} title={title} size="medium" footer={footer} closeOnOverlayClick={!busy}>
      {result ? (
        <div className="space-y-4" role="status">
          {result.succeeded?.length > 0 && (
            <p className="flex items-center gap-2 text-sm font-medium text-success-fg">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t(`bulk.${action}.done`, { count: result.succeeded.length })}
            </p>
          )}
          {result.failed?.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm font-medium text-danger-fg">
                <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('bulk.failed', { count: result.failed.length })}
              </p>
              <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-lg border border-line text-sm">
                {result.failed.map((f, i) => (
                  <li key={`${f.id}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2">
                    <span className="font-medium text-ink" dir="ltr">
                      #{f.report_number || numberOf(f.id) || f.id}
                    </span>
                    <span className="text-ink-muted">{failureText(f)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!result.succeeded?.length && !result.failed?.length && <p className="text-sm text-ink-muted">{t('bulk.nothing')}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">{t(`bulk.${action}.intro`, { count: cases.length })}</p>
          {action === 'acknowledge' && (
            <AcknowledgePreview
              preview={preview}
              onRetry={loadPreview}
              numberOf={(id) => cases.find((c) => String(c.id) === String(id))?.report_number}
              skippedText={failureText}
            />
          )}
          {action === 'assign' && (
            <>
              <Input
                label={t('bulk.assign.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                startAdornment={<Search className="h-4 w-4 text-ink-subtle" aria-hidden="true" />}
              />
              <div role="radiogroup" aria-label={t('bulk.assign.person')} className="max-h-64 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line">
                {people.length === 0 && <p className="p-3 text-sm text-ink-muted">{t('assign.none')}</p>}
                {people.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-hover has-[:checked]:bg-accent-soft">
                    <input
                      type="radio"
                      name="bulk-assignee"
                      value={p.id}
                      checked={String(assigneeId) === String(p.id)}
                      onChange={() => {
                        setAssigneeId(p.id);
                        setError(null);
                      }}
                      className="h-4 w-4 shrink-0 accent-[var(--xp-accent)]"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink" dir="auto">
                        {p.full_name || p.username}
                      </span>
                      <span className="block text-xs text-ink-muted">{nameFor(p.role)}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-ink-muted">{t('bulk.assign.note')}</p>
            </>
          )}
          {error && <Alert variant="error">{error}</Alert>}
        </div>
      )}
    </Modal>
  );
};

/** The text each reporter would get, and the cases that would be skipped (XPAI-220 §1a). */
const AcknowledgePreview = ({ preview, onRetry, numberOf, skippedText }) => {
  const { t } = useTranslation('cases');
  if (preview.status === 'loading' || preview.status === 'idle') {
    return (
      <div className="space-y-2" aria-busy="true">
        <span className="sr-only">{t('bulk.acknowledge.previewLoading')}</span>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (preview.status === 'error') {
    return (
      <Alert variant="error">
        <p>{t('bulk.acknowledge.previewFailed', { error: preview.error })}</p>
        <Button variant="secondary" size="small" className="mt-2" onClick={onRetry}>
          {t('common:actions.retry')}
        </Button>
      </Alert>
    );
  }
  const { items, skipped } = preview;
  return (
    <div className="space-y-4">
      {items.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">{t('bulk.acknowledge.previewTitle', { count: items.length })}</h3>
          <ul className="max-h-72 space-y-2 overflow-y-auto">
            {items.map((item, i) => (
              <li key={`${item.id}-${i}`} className="rounded-lg border-s-4 border-line-accent bg-sunken px-3 py-2">
                <p className="text-xs text-ink-muted">
                  <span dir="ltr">#{item.report_number || numberOf(item.id) || item.id}</span>
                  {item.language && <> · {t('bulk.acknowledge.inLanguage', { language: languageName(item.language) })}</>}
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-ink-secondary" dir="auto" lang={item.language || undefined}>
                  {item.content || '—'}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Alert variant="warning">{t('bulk.acknowledge.noneToSend')}</Alert>
      )}
      {skipped.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <MinusCircle className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            {t('bulk.acknowledge.skipped', { count: skipped.length })}
          </p>
          <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line text-sm">
            {skipped.map((f, i) => (
              <li key={`${f.id}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2">
                <span className="font-medium text-ink" dir="ltr">
                  #{f.report_number || numberOf(f.id) || f.id}
                </span>
                <span className="text-ink-muted">{skippedText(f)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default BulkActionModal;
