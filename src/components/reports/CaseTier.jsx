// src/components/reports/CaseTier.jsx
//
// A case's confidentiality tier, and changing it (XPAI-155; CASE_TIER.md).
// A case is filed at its report type's tier (`tier_floor`). With
// report:manage it can be raised, and brought back down, but never below
// that floor. PUT /reports/{id}/tier { tier, reason } (reason 3–500
// characters, audited with the old and new tier).
//
// Options the server would refuse are disabled up front: those below the
// floor ("Report type minimum"), and those the viewer's own role isn't
// cleared for (confidential needs report:read_confidential, restricted
// report:read_restricted), since the case would vanish from them (403).
//
// Raising a tier can take the case off an assignee who isn't cleared for it;
// the reply says so (`tier_change.reassigned`) and carries the new
// `assigned_to_name` or a `routing_note` saying why nobody qualified.
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Lock, ShieldCheck } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api';
import { useCan } from '../../hooks/useCan';
import { PERM } from '../../utils/permissions';
import { CONFIDENTIALITY_TIERS } from '../../utils/reportTypes';
import { describeError } from '../../utils/errors';
import { TierBadge, formatWhen } from './CaseGovernance';

const ORDER = ['standard', 'confidential', 'restricted'];
const CLEARANCE = { confidential: PERM.reportReadConfidential, restricted: PERM.reportReadRestricted };
const REASON_MIN = 3;
const REASON_MAX = 500;

const tierLabel = (tier) => CONFIDENTIALITY_TIERS.find((option) => option.value === tier)?.label || tier;
const rank = (tier) => Math.max(0, ORDER.indexOf(tier));

const CaseTierCard = ({ report, canChange, onUpdated }) => {
  const { t } = useTranslation('cases');
  const can = useCan();
  const selectId = useId();
  const current = report?.confidentiality_tier || 'standard';
  const floor = report?.tier_floor || null;
  const [tier, setTier] = useState(current);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null); // what the last change did to the assignment

  // A refreshed case resets the form.
  useEffect(() => {
    setTier(current);
    setReason('');
  }, [current, report?.id]);

  const blockedReason = (option) => {
    if (floor && rank(option) < rank(floor)) return t('tierChange.belowFloorHint');
    if (CLEARANCE[option] && !can(CLEARANCE[option])) return t('tierChange.notClearedHint');
    return null;
  };

  const reasonTooShort = reason.trim().length < REASON_MIN;
  const unchanged = tier === current;

  const save = async (event) => {
    event.preventDefault();
    if (unchanged || reasonTooShort) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await reportsAPI.changeTier(report.id, { tier, reason: reason.trim() });
      const change = updated?.tier_change || {};
      if (change.changed === false) {
        toast.info(t('tierChange.alreadyAt', { tier: tierLabel(tier) }));
      } else {
        toast.success(t('tierChange.changed', { tier: tierLabel(tier) }));
        if (change.reassigned) {
          setNotice(
            updated.assigned_to_name
              ? t('tierChange.reassignedTo', { tier: tierLabel(tier), name: updated.assigned_to_name })
              : t('tierChange.reassignedNobody', { tier: tierLabel(tier) }) + (updated.routing_note ? ` ${updated.routing_note}` : ''),
          );
        }
      }
      const { tier_change: _ignored, ...caseOnly } = updated || {};
      onUpdated?.(caseOnly);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const code = detail?.code;
      if (code === 'below_tier_floor') {
        setError(t('tierChange.belowFloor', { floor: tierLabel(detail.floor || floor) }));
      } else if (code === 'not_cleared' || err?.response?.status === 403) {
        setError(t('tierChange.notCleared', { tier: tierLabel(tier) }));
      } else if (err?.response?.status === 404) {
        setError(t('tierChange.notFound'));
      } else {
        const described = describeError(err);
        setError([described.summary, ...described.problems.map((p) => p.message)].filter(Boolean).join(' '));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('tierChange.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
          {current === 'standard' ? (
            <span className="font-medium">{tierLabel('standard')}</span>
          ) : (
            <TierBadge tier={current} size="medium" />
          )}
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          {floor && (
            <>
              <dt className="text-ink-muted">{t('tierChange.floor')}</dt>
              <dd className="text-ink-secondary">{tierLabel(floor)}</dd>
            </>
          )}
          {report?.tier_changed_at && (
            <>
              <dt className="text-ink-muted">{t('tierChange.lastChanged')}</dt>
              <dd className="text-ink-secondary">{formatWhen(report.tier_changed_at)}</dd>
            </>
          )}
        </dl>

        {notice && (
          <p role="status" className="rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-xs text-warning-fg" dir="auto">
            {notice}
          </p>
        )}

        {canChange && (
          <form onSubmit={save} className="space-y-2 border-t border-line-subtle pt-3">
            <label htmlFor={selectId} className="block text-sm font-medium text-ink-secondary">
              {t('tierChange.label')}
            </label>
            <select
              id={selectId}
              value={tier}
              onChange={(event) => {
                setTier(event.target.value);
                setError(null);
              }}
              disabled={busy}
              className="block h-10 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-ink outline-none hover:border-line-strong focus:border-line-accent focus:ring-2 focus:ring-accent-ring"
            >
              {ORDER.map((option) => {
                const blocked = option !== current && blockedReason(option);
                return (
                  <option key={option} value={option} disabled={Boolean(blocked)} title={blocked || undefined}>
                    {blocked ? t('tierChange.optionBlocked', { tier: tierLabel(option), why: blocked }) : tierLabel(option)}
                  </option>
                );
              })}
            </select>
            {!unchanged && (
              <>
                <Textarea
                  label={t('tierChange.reason')}
                  value={reason}
                  onChange={(event) => setReason(event.target.value.slice(0, REASON_MAX))}
                  maxLength={REASON_MAX}
                  rows={3}
                  required
                  helperText={t('tierChange.reasonHint', { min: REASON_MIN, count: REASON_MAX - reason.length })}
                  dir="auto"
                />
                {rank(tier) > rank(current) && (
                  <p className="flex items-start gap-1.5 text-xs text-ink-muted">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    {t('tierChange.raiseNote', { tier: tierLabel(tier) })}
                  </p>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="text-xs text-danger-fg">
                {error}
              </p>
            )}
            {!unchanged && (
              <div className="flex gap-2">
                <Button type="submit" size="small" isLoading={busy} disabled={reasonTooShort} className="flex-1">
                  {t('tierChange.save', { tier: tierLabel(tier) })}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="small"
                  disabled={busy}
                  onClick={() => {
                    setTier(current);
                    setReason('');
                    setError(null);
                  }}
                >
                  {t('common:actions.cancel')}
                </Button>
              </div>
            )}
          </form>
        )}
      </Card.Content>
    </Card>
  );
};

export default CaseTierCard;
