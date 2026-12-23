// src/components/reports/BulkActionModal.jsx
//
// Assign or acknowledge many cases at once (XPAI-220): POST /reports/bulk.
// Each case is checked exactly as the single action would check it and
// succeeds or fails on its own, so the dialog ends on a result: how many
// went through, and each refusal with its reason.
//
//   assign       pick one person; report:manage + report:read_all
//   acknowledge  posts the standard acknowledgement to each reporter, from
//                the caller, and stops the acknowledgement clock
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Search, XCircle } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Input from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';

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
const BulkActionModal = ({ isOpen, onClose, action, cases, assignees = [], nameFor = (c) => c, onDone }) => {
  const { t } = useTranslation('cases');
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

  const close = () => {
    if (busy) return;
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
    setRan(cases);
    try {
      const res = await reportsAPI.bulkAction({ action, caseIds: cases.map((c) => c.id), assigneeId: action === 'assign' ? assigneeId : null });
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
      <Button onClick={run} isLoading={busy} disabled={action === 'assign' && !assigneeId}>
        {action === 'assign'
          ? chosen
            ? t('bulk.assign.confirmTo', { count: cases.length, name: chosen.full_name || chosen.username })
            : t('bulk.assign.confirm', { count: cases.length })
          : t('bulk.acknowledge.confirm', { count: cases.length })}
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
            <blockquote className="rounded-lg border-s-4 border-line-accent bg-sunken px-3 py-2 text-sm text-ink-secondary">
              {/* The case number is filled in per case when the message is sent (XPAI-220). */}
              {t('bulk.acknowledge.message', {
                number: cases.length === 1 && cases[0]?.report_number ? `#${cases[0].report_number}` : t('bulk.acknowledge.eachNumber'),
              })}
            </blockquote>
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

export default BulkActionModal;
