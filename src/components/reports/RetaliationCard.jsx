// src/components/reports/RetaliationCard.jsx
//
// Retaliation concern (XPAI-129). The flag is set by the reporter answering
// Yes to "Are you concerned about retaliation?", by a "Retaliation" report
// category, or by staff with a reason. "Not sure" sets nothing but is shown
// here for a handler to see.
//
// A flagged case is restricted, keeps the reporter's whole management chain
// off it and goes to the retaliation route on the escalation policy.
// Clearing removes the chain exclusions; the tier stays (lowering it is the
// tier card). Setting and clearing need report:manage and a reason.
//
// The staff member setting the flag may be in that chain themselves: the
// response then says caller_excluded and the page leaves the case.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Input, { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { formatWhen } from './CaseGovernance';

const REASON_MIN = 3;
const REASON_MAX = 1000;
const REF_MAX = 100;
const KNOWN_ERRORS = ['already_flagged', 'not_flagged', 'people_only'];

/**
 * Props:
 *   report      – the case
 *   canChange   – report:manage
 *   onChanged() – re-read the case and its timeline
 *   onLeft()    – the caller lost access by flagging (in the reporter's chain)
 */
const RetaliationCard = ({ report, canChange, onChanged, onLeft }) => {
  const { t } = useTranslation('cases');
  const r = report?.retaliation || null;
  const flagged = Boolean(r?.flagged);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Nothing to say and nothing the viewer may do.
  const answer = r?.reporter_answer;
  const answered = answer === 'yes' || answer === 'not_sure';
  if (!r && !canChange) return null;
  if (!flagged && !answered && !canChange) return null;

  const close = () => {
    setOpen(false);
    setReason('');
    setReference('');
    setError(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (reason.trim().length < REASON_MIN) {
      setError(t('retaliation.errors.reasonShort', { count: REASON_MIN }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await reportsAPI.setRetaliation(report.id, {
        flagged: !flagged,
        reason: reason.trim(),
        earlierReference: reference.trim().replace(/^#/, ''),
      });
      if (result?.caller_excluded) {
        toast.info(t('retaliation.callerExcluded'));
        onLeft?.();
        return;
      }
      toast.success(flagged ? t('retaliation.cleared') : t('retaliation.flagged'));
      close();
      onChanged?.();
    } catch (err) {
      const { code, summary } = describeError(err);
      setError(KNOWN_ERRORS.includes(code) ? t(`retaliation.errors.${code}`) : summary);
      if (code === 'already_flagged' || code === 'not_flagged') onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const by = r?.flagged_by && typeof r.flagged_by === 'object' ? r.flagged_by.name : null;
  const when = r?.flagged_at ? formatWhen(r.flagged_at, { time: false }) : null;
  const sources = Array.isArray(r?.sources) ? r.sources : [];
  // A staff flag names who raised it (flagged_by.name, XPAI-129), so the name
  // shows once, in "Flagged by", and the line below carries only the date.
  const sourceText = (s) => ((s === 'staff' || s === 'manual') && by ? by : t(`retaliation.sources.${s}`, { defaultValue: s }));
  const nameShown = Boolean(by) && sources.some((s) => s === 'staff' || s === 'manual');

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <ShieldAlert className={`h-4 w-4 ${flagged ? 'text-danger-fg' : 'text-accent-fg'}`} aria-hidden="true" />
          {t('retaliation.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-3">
        {flagged ? (
          <>
            <p className="text-sm font-medium text-ink">{t('retaliation.isFlagged')}</p>
            <p className="text-xs text-ink-muted">{t('retaliation.whatItDoes')}</p>
          </>
        ) : (
          <p className="text-sm text-ink-secondary">{t('retaliation.notFlagged')}</p>
        )}

        {(sources.length > 0 || answered || by || when || r?.reason || r?.earlier_reference) && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-line-subtle pt-3 text-xs">
            {sources.length > 0 && (
              <>
                <dt className="text-ink-muted">{t('retaliation.source')}</dt>
                <dd className="text-ink-secondary">
                  <bdi>{[...new Set(sources.map(sourceText))].join(t('records.listSeparator'))}</bdi>
                </dd>
              </>
            )}
            {answered && (
              <>
                <dt className="text-ink-muted">{t('retaliation.reporterAnswer')}</dt>
                <dd className="text-ink-secondary">{t(`retaliation.answer.${answer}`)}</dd>
              </>
            )}
            {flagged && (nameShown ? when : by || when) && (
              <>
                <dt className="text-ink-muted">{t(nameShown ? 'retaliation.flaggedOnLabel' : 'retaliation.flaggedLabel')}</dt>
                <dd className="text-ink-secondary">
                  {nameShown
                    ? when
                    : by && when ? t('records.byOn', { name: by, date: when }) : by ? t('records.by', { name: by }) : when}
                </dd>
              </>
            )}
            {flagged && r?.reason && (
              <>
                <dt className="text-ink-muted">{t('records.reason')}</dt>
                <dd className="text-ink-secondary" dir="auto">{r.reason}</dd>
              </>
            )}
            {r?.earlier_reference && (
              <>
                <dt className="text-ink-muted">{t('retaliation.earlierRef')}</dt>
                <dd className="font-mono text-ink-secondary" dir="ltr">{r.earlier_reference}</dd>
              </>
            )}
          </dl>
        )}

        {canChange && !open && (
          <Button
            variant="secondary"
            size="small"
            startIcon={ShieldAlert}
            onClick={() => setOpen(true)}
            fullWidth
          >
            {flagged ? t('retaliation.clear') : t('retaliation.set')}
          </Button>
        )}
        {canChange && open && (
          <form className="space-y-2 border-t border-line-subtle pt-3" onSubmit={submit} noValidate>
            {!flagged && <Alert variant="warning">{t('retaliation.setWarning')}</Alert>}
            {flagged && <p className="text-xs text-ink-muted">{t('retaliation.clearNote')}</p>}
            <Textarea
              label={flagged ? t('retaliation.clearReason') : t('retaliation.setReason')}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value.slice(0, REASON_MAX));
                setError(null);
              }}
              maxLength={REASON_MAX}
              rows={3}
              required
              dir="auto"
              autoFocus
              error={error}
              helperText={error ? undefined : t('retaliation.reasonHint')}
            />
            {!flagged && (
              <Input
                label={t('retaliation.earlierRefOptional')}
                value={reference}
                onChange={(e) => setReference(e.target.value.slice(0, REF_MAX))}
                maxLength={REF_MAX}
                dir="ltr"
                helperText={t('retaliation.earlierRefHint')}
              />
            )}
            <div className="flex gap-2">
              <Button type="submit" size="small" variant={flagged ? 'primary' : 'danger'} isLoading={busy} className="flex-1">
                {flagged ? t('retaliation.clear') : t('retaliation.set')}
              </Button>
              <Button type="button" variant="ghost" size="small" onClick={close} disabled={busy}>
                {t('common:actions.cancel')}
              </Button>
            </div>
          </form>
        )}
      </Card.Content>
    </Card>
  );
};

export default RetaliationCard;
