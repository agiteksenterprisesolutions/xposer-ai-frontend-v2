// src/pages/admin/ChangeRequests.jsx
//
// Change requests (XPAI-212, docs FOUR_EYES.md). A save to a protected setting
// (escalation policy, routing rules, an active report type's tier/owners/
// retention, retention, AI switches) is held here until a second person with
// `config:approve` approves it (which applies it) or rejects it. Requests
// expire after 7 days.
//
// Approvers see every request; anyone else sees only their own, and may
// withdraw them. Nobody approves their own change: on your own request the
// Approve and Reject buttons give way to Withdraw.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Check, Hourglass, Undo2, X } from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import Alert from '../../components/ui/Alert';
import Modal from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Input';
import { changeRequestsAPI } from '../../api/changeRequests';
import { usePendingChanges } from '../../store/pendingChangesStore';
import { useAuthStore } from '../../store/authStore';
import { changeKindLabel, changedFields, fieldLabel, showValue } from '../../utils/changeRequests';
import { describeError } from '../../utils/errors';
import { formatDateTime } from '../../utils/formatters';
import useSEO from '../../hooks/useSEO';

const STATUS_VARIANT = {
  pending: 'info',
  approved: 'success',
  rejected: 'danger',
  withdrawn: 'default',
  expired: 'warning',
  failed: 'danger',
};

// Codes the API documents for approve / reject / withdraw.
const KNOWN_ERRORS = ['own_request', 'approver_only', 'not_found', 'not_pending', 'expired', 'change_failed'];

const errorText = (t, err) => {
  const code = err?.response?.data?.detail?.code || err?.response?.data?.code;
  if (code === 'change_failed') {
    const why = err?.response?.data?.detail?.error || err?.response?.data?.error;
    return why ? t('changeRequests.errors.change_failedWhy', { error: why }) : t('changeRequests.errors.change_failed');
  }
  if (KNOWN_ERRORS.includes(code)) return t(`changeRequests.errors.${code}`);
  return describeError(err).summary;
};

const Values = ({ cr }) => {
  const { t } = useTranslation('admin');
  const fields = changedFields(cr);
  const showCurrent = cr.status === 'pending' && cr.current && typeof cr.current === 'object';
  if (!fields.length) return null;
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[28rem] text-sm">
        <caption className="sr-only">{t('changeRequests.valuesCaption')}</caption>
        <thead>
          <tr className="border-b border-line text-start text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <th scope="col" className="py-2 pe-4 text-start">{t('changeRequests.col.field')}</th>
            <th scope="col" className="py-2 pe-4 text-start">{t('changeRequests.col.before')}</th>
            <th scope="col" className="py-2 pe-4 text-start">{t('changeRequests.col.after')}</th>
            {showCurrent && <th scope="col" className="py-2 text-start">{t('changeRequests.col.now')}</th>}
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field} className="border-b border-line-subtle align-top last:border-0">
              <th scope="row" className="py-2 pe-4 text-start font-medium text-ink">{fieldLabel(field)}</th>
              <td className="py-2 pe-4 text-ink-muted break-words" dir="auto">{showValue(cr.before?.[field], field)}</td>
              <td className="py-2 pe-4 font-medium text-ink break-words" dir="auto">{showValue(cr.after?.[field], field)}</td>
              {showCurrent && <td className="py-2 text-ink-secondary break-words" dir="auto">{showValue(cr.current?.[field], field)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const RequestCard = ({ cr, mine, canApprove, busy, onApprove, onReject, onWithdraw, highlighted, cardRef }) => {
  const { t } = useTranslation('admin');
  const pending = cr.status === 'pending';
  return (
    <div ref={cardRef} className={highlighted ? 'rounded-xl ring-2 ring-accent-ring' : ''}>
    <Card aria-labelledby={`cr-${cr.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`cr-${cr.id}`} className="text-base font-semibold text-ink">{changeKindLabel(cr)}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {mine
              ? t('changeRequests.askedByYou', { date: formatDateTime(cr.requested_at) })
              : t('changeRequests.askedBy', { name: cr.requested_by?.name || t('changeRequests.someone'), date: formatDateTime(cr.requested_at) })}
            {pending && cr.expires_at && <> · {t('changeRequests.expires', { date: formatDateTime(cr.expires_at) })}</>}
          </p>
          {cr.decided_at && (
            <p className="mt-0.5 text-sm text-ink-muted">
              {t(`changeRequests.decided.${cr.status}`, {
                name: cr.decided_by?.name || t('changeRequests.someone'),
                date: formatDateTime(cr.decided_at),
                defaultValue: formatDateTime(cr.decided_at),
              })}
            </p>
          )}
        </div>
        <Badge variant={STATUS_VARIANT[cr.status] || 'default'} size="small" dot>
          {t(`changeRequests.status.${cr.status}`, { defaultValue: cr.status })}
        </Badge>
      </div>

      {cr.reason && (
        <p className="mt-3 text-sm text-ink-secondary">
          <span className="font-medium text-ink">{t('changeRequests.reason')}</span> <span dir="auto">{cr.reason}</span>
        </p>
      )}
      {cr.error && (
        <p className="mt-3 text-sm text-danger-fg">
          <span className="font-medium">{t('changeRequests.failedBecause')}</span> <span dir="auto">{cr.error}</span>
        </p>
      )}

      <Values cr={cr} />

      {pending && (mine || canApprove) && (
        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-line-subtle pt-4">
          {mine ? (
            <Button variant="secondary" size="small" startIcon={Undo2} onClick={() => onWithdraw(cr)} disabled={busy}>
              {t('changeRequests.withdraw')}
            </Button>
          ) : (
            <>
              <Button variant="secondary" size="small" startIcon={X} onClick={() => onReject(cr)} disabled={busy}>
                {t('changeRequests.reject')}
              </Button>
              <Button size="small" startIcon={Check} onClick={() => onApprove(cr)} loading={busy} disabled={busy}>
                {t('changeRequests.approve')}
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
    </div>
  );
};

const ChangeRequests = () => {
  const { t } = useTranslation('admin');
  useSEO({ title: t('changeRequests.title'), description: t('changeRequests.intro'), noIndex: true });
  const user = useAuthStore((s) => s.user);
  const refreshPending = usePendingChanges((s) => s.refresh);
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get('id');

  const [filter, setFilter] = useState('pending');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const focusRef = useRef(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await changeRequestsAPI.list({ status: filter === 'pending' ? 'pending' : undefined }));
    } catch (err) {
      setData({ items: [] });
      setError(describeError(err).summary);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  // A link from a "Waiting for approval" notice: bring that request into view.
  const items = useMemo(() => data?.items || [], [data]);
  useEffect(() => {
    if (focusId && focusRef.current) focusRef.current.scrollIntoView?.({ block: 'center' });
  }, [focusId, items]);

  const isMine = (cr) => Boolean(user?.id && cr.requested_by?.id && String(cr.requested_by.id) === String(user.id));

  const act = async (cr, run, done) => {
    setBusyId(cr.id);
    try {
      await run();
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(errorText(t, err));
      return false;
    } finally {
      setBusyId(null);
      load();
      refreshPending();
    }
  };

  const approve = (cr) =>
    act(cr, () => changeRequestsAPI.approve(cr.id), t('changeRequests.toast.approved', { setting: changeKindLabel(cr) }));
  const withdraw = (cr) =>
    act(cr, () => changeRequestsAPI.withdraw(cr.id), t('changeRequests.toast.withdrawn', { setting: changeKindLabel(cr) }));
  const confirmReject = async () => {
    const cr = rejecting;
    const ok = await act(cr, () => changeRequestsAPI.reject(cr.id, reason.trim()), t('changeRequests.toast.rejected', { setting: changeKindLabel(cr) }));
    if (ok) {
      setRejecting(null);
      setReason('');
    }
  };

  const canApprove = Boolean(data?.can_approve);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('changeRequests.title')}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          {canApprove ? t('changeRequests.introApprover') : t('changeRequests.intro')}
        </p>
      </div>

      {data?.four_eyes === false && <Alert variant="info">{t('changeRequests.fourEyesOff')}</Alert>}

      <div className="inline-flex rounded-lg border border-line p-0.5" role="group" aria-label={t('changeRequests.filterLabel')}>
        {['pending', 'all'].map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === id ? 'bg-accent-soft text-accent-fg' : 'text-ink-muted hover:bg-hover hover:text-ink'
            }`}
          >
            {t(`changeRequests.filter.${id}`)}
          </button>
        ))}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {!data ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : items.length === 0 ? (
        !error && (
          <Card>
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <Hourglass className="h-8 w-8 text-ink-subtle" aria-hidden="true" />
              <p className="font-medium text-ink">{t(filter === 'pending' ? 'changeRequests.emptyPending' : 'changeRequests.empty')}</p>
            </div>
          </Card>
        )
      ) : (
        <div className="space-y-4">
          {items.map((cr) => (
            <RequestCard
              key={cr.id}
              cr={cr}
              mine={isMine(cr)}
              canApprove={canApprove}
              busy={busyId === cr.id}
              onApprove={approve}
              onReject={(c) => {
                setReason('');
                setRejecting(c);
              }}
              onWithdraw={withdraw}
              highlighted={focusId === cr.id}
              cardRef={focusId === cr.id ? focusRef : undefined}
            />
          ))}
        </div>
      )}

      <Modal
        isOpen={Boolean(rejecting)}
        onClose={busyId ? () => {} : () => setRejecting(null)}
        title={t('changeRequests.rejectTitle')}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setRejecting(null)} disabled={Boolean(busyId)}>
              {t('common:actions.cancel')}
            </Button>
            <Button variant="danger" onClick={confirmReject} loading={Boolean(busyId)} disabled={Boolean(busyId)}>
              {t('changeRequests.reject')}
            </Button>
          </div>
        }
      >
        {rejecting && (
          <div className="space-y-3">
            <p className="text-sm text-ink-secondary">{t('changeRequests.rejectBody', { setting: changeKindLabel(rejecting) })}</p>
            <Textarea
              label={t('changeRequests.rejectReason')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={1000}
              helperText={t('changeRequests.rejectReasonHint')}
            />
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ChangeRequests;
