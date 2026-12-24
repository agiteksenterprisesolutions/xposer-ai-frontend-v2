// src/components/reports/AssignCaseModal.jsx
//
// The case's Assign window (XPAI-34, CASE_ASSIGN.md). GET
// /reports/{id}/assignees lists every active staff account, searchable, each
// checked exactly as saving the assignment would check it: those who can take
// the case first (fewest open cases first), then the rest greyed out with the
// reason. The server decides; this window never works eligibility out itself.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Search } from 'lucide-react';
import { toast } from 'react-toastify';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { reportsAPI } from '../../api/reports';
import { describeError, errorSummary } from '../../utils/errors';

const LIMIT = 50;
const KNOWN_CODES = ['excluded', 'is_reporter', 'no_case_access', 'assignee_out_of_scope', 'assignee_cannot_investigate'];

/** A refusal code in words; the server's own sentence for anything else. */
const assignRefusal = (t, code, tier, fallback) => {
  if (code === 'not_cleared' && tier) {
    return t(`assign.notCleared.${tier}`, { defaultValue: t('assign.notClearedOther', { tier }) });
  }
  if (KNOWN_CODES.includes(code)) return t(`assign.refused.${code}`);
  return fallback || null;
};

const AssignCaseModal = ({ isOpen, report, onClose, onAssigned }) => {
  const { t } = useTranslation('cases');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null); // { items, total, assignable }
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(null); // the id being assigned
  const requestRef = useRef(0);

  const reportId = report?.id;
  const tier = report?.confidentiality_tier;

  // Debounced search; a stale answer never overwrites a newer one.
  useEffect(() => {
    if (!isOpen || !reportId) return undefined;
    const ticket = ++requestRef.current;
    setLoading(true);
    const timer = setTimeout(() => {
      reportsAPI
        .getAssignees(reportId, { q: query.trim() || undefined, limit: LIMIT })
        .then((data) => {
          if (ticket !== requestRef.current) return;
          setResult({ items: Array.isArray(data?.items) ? data.items : [], total: data?.total ?? 0, assignable: data?.assignable ?? 0 });
          setLoadError(null);
        })
        .catch((error) => {
          if (ticket !== requestRef.current) return;
          const { code } = describeError(error);
          setLoadError(code === 'assign_not_allowed' ? t('assign.notAllowedHere') : errorSummary(error));
        })
        .finally(() => {
          if (ticket === requestRef.current) setLoading(false);
        });
    }, query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [isOpen, reportId, query, t]);

  // Fresh each time it opens.
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSaving(null);
    }
  }, [isOpen]);

  const assign = async (person) => {
    if (saving) return;
    setSaving(person.id);
    try {
      await reportsAPI.updateReport(reportId, { assigned_to: person.id }, { quiet: true });
      toast.success(t('assign.assigned'));
      onAssigned?.();
    } catch (error) {
      const { code } = describeError(error);
      toast.error(assignRefusal(t, code, tier, null) || errorSummary(error));
      setSaving(null);
    }
  };

  const items = result?.items || [];
  const shown = items.length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title={t('assign.title')}
      size="medium"
      footer={
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose} disabled={Boolean(saving)}>
            {t('common:actions.cancel')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">{t('assign.description')}</p>

        <Input
          label={t('assign.search')}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          startAdornment={<Search className="h-4 w-4 text-ink-subtle" aria-hidden="true" />}
          helperText={t('assign.searchHint')}
        />

        {loadError && <Alert variant="error">{loadError}</Alert>}

        {!loadError && (
          <>
            <p className="text-xs text-ink-muted" role="status" aria-live="polite">
              {loading ? t('assign.loading') : result ? t('assign.counts', { assignable: result.assignable, total: result.total }) : ''}
            </p>

            <div className="max-h-80 overflow-y-auto divide-y divide-line-subtle rounded-lg border border-line-subtle" aria-busy={loading}>
              {loading && !result && (
                <div aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 p-3">
                      <Skeleton.Circle size="h-10 w-10" />
                      <div className="space-y-1.5">
                        <Skeleton.Text size="sm" className="w-36" />
                        <Skeleton.Text size="xs" className="w-20" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {result && shown === 0 && <p className="p-3 text-sm text-ink-muted">{query ? t('assign.noMatch') : t('assign.none')}</p>}

              {items.map((person) => {
                const name = person.full_name || person.username;
                const reason = person.can_assign ? null : assignRefusal(t, person.code, tier, person.message) || t('assign.cantTake');
                const isCurrent = Boolean(person.is_current_assignee);
                const blocked = !person.can_assign || isCurrent;
                return (
                  // Greyed-out rows stay focusable (aria-disabled), so their
                  // reason can be reached by keyboard and screen reader.
                  <button
                    key={person.id}
                    type="button"
                    aria-disabled={blocked || Boolean(saving)}
                    onClick={() => !blocked && assign(person)}
                    className={`group flex w-full items-center justify-between gap-3 p-3 text-start transition-colors ${
                      blocked ? 'cursor-not-allowed' : 'hover:bg-subtle'
                    }`}
                  >
                    <span className={`flex min-w-0 items-center gap-3 ${person.can_assign ? '' : 'opacity-60'}`}>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft font-bold text-accent-fg" aria-hidden="true">
                        {name?.charAt(0)?.toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink group-hover:text-accent-fg" dir="auto">
                          {name}
                        </span>
                        <span className="block truncate text-xs text-ink-muted" dir="auto">
                          {[person.role_name, person.email].filter(Boolean).join(' · ')}
                        </span>
                        {reason && (
                          <span className="block text-xs text-warning-fg" dir="auto">
                            {reason}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-ink-muted">
                      {isCurrent ? (
                        <span className="rounded bg-info-soft px-1.5 py-0.5 font-medium text-info-fg">{t('assign.current')}</span>
                      ) : (
                        typeof person.open_cases === 'number' && <span>{t('assign.openCases', { count: person.open_cases })}</span>
                      )}
                      {!blocked && <ArrowRight className="h-4 w-4 text-ink-subtle group-hover:text-accent-fg" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {result && result.total > shown && <p className="text-xs text-ink-muted">{t('assign.more', { shown, total: result.total })}</p>}
          </>
        )}
      </div>
    </Modal>
  );
};

export default AssignCaseModal;
