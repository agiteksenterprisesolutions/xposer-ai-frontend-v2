// src/components/reports/CheckinsCard.jsx
//
// Check-ins with the reporter after closing (XPAI-130). Closing a case plans
// one check-in per month in the schedule (default 3, 6, 12 and 24 months
// after closure); when one falls due the owner is reminded, and someone with
// report:manage sends it from here. It goes to the reporter's mailbox as a
// normal message, pre-filled with the default text, which can be edited. A
// reply from the reporter marks it replied.
//
// Stopping (report:manage, with a reason) skips every check-in still open,
// and closing the case again plans none. Reopening cancels unsent ones.
//
// Shown on resolved and closed cases, and on any case that has check-ins or
// had them stopped. Staff only: the server answers 404 to anyone else.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock, Send, Square } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { monthsText } from '../../utils/checkins';
import { formatWhen } from './CaseGovernance';

const CONTENT_MAX = 5000;
const REASON_MIN = 3;
const REASON_MAX = 500;
const OPEN = ['scheduled', 'due'];
const STATUS_VARIANT = { scheduled: 'default', due: 'warning', sent: 'info', replied: 'success', skipped: 'default', cancelled: 'default' };
const KNOWN_ERRORS = ['checkin_not_found', 'checkin_not_open', 'disposed', 'message_failed', 'checkins_already_stopped', 'people_only'];
const SHOWN_ON = ['resolved', 'closed'];

const personName = (p) => (p && typeof p === 'object' ? p.name || p.email || null : p || null);

/**
 * Props:
 *   report      – the case
 *   canManage   – report:manage: send and stop
 *   onChanged() – after a change: re-read the timeline
 */
const CheckinsCard = ({ report, canManage, onChanged }) => {
  const { t } = useTranslation('cases');
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [sending, setSending] = useState(null); // n of the check-in being written
  const [stopping, setStopping] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    reportsAPI
      .getCheckins(report.id)
      .then(setData)
      .catch((err) => setLoadError(describeError(err).summary));
  }, [report.id]);
  useEffect(load, [load]);

  const checkins = data?.checkins || [];
  const stopped = data?.stopped || null;
  const relevant = checkins.length > 0 || stopped || SHOWN_ON.includes(report.status);
  if (!relevant) return null;
  if (loadError && !data) {
    return canManage ? (
      <Card>
        <Card.Content>
          <Alert variant="error">{loadError}</Alert>
        </Card.Content>
      </Card>
    ) : null;
  }

  const errorText = (err) => {
    const { code, summary } = describeError(err);
    if (code === 'checkin_not_open' || code === 'checkins_already_stopped') load();
    return KNOWN_ERRORS.includes(code) ? t(`checkins.errors.${code}`) : summary;
  };

  const done = (next, message) => {
    setData(next);
    setSending(null);
    setStopping(false);
    toast.success(message);
    onChanged?.();
  };

  const anyOpen = checkins.some((c) => OPEN.includes(c.status));
  const schedule = data?.schedule_months;

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('checkins.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-3">
        {!data ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <>
            {stopped && (
              <Alert variant="info" title={t('checkins.stoppedTitle')}>
                <p>
                  {t('checkins.stoppedBy', {
                    name: personName(stopped.by) || t('timeline.system'),
                    date: formatWhen(stopped.at, { time: false }),
                  })}
                </p>
                {stopped.reason && (
                  <p className="mt-1 whitespace-pre-wrap" dir="auto">
                    {stopped.reason}
                  </p>
                )}
              </Alert>
            )}

            {checkins.length === 0 && !stopped && (
              <p className="text-sm text-ink-muted">
                {Array.isArray(schedule) && schedule.length
                  ? t('checkins.planned', { when: monthsText(schedule) })
                  : t('checkins.noneSet')}
              </p>
            )}

            {checkins.length > 0 && (
              <ol className="divide-y divide-line rounded-lg border border-line">
                {checkins.map((c) => (
                  <li key={c.n} className="space-y-2 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-ink">
                          {t('checkins.item', { count: c.months, n: c.n })}
                        </span>
                        <Badge variant={STATUS_VARIANT[c.status] || 'default'} size="small">
                          {t(`checkins.status.${c.status}`, { defaultValue: c.status })}
                        </Badge>
                      </div>
                      {canManage && OPEN.includes(c.status) && sending !== c.n && !stopped && (
                        <Button size="small" variant={c.status === 'due' ? 'primary' : 'secondary'} startIcon={Send} onClick={() => setSending(c.n)}>
                          {t('checkins.send')}
                        </Button>
                      )}
                    </div>
                    <CheckinDates c={c} />
                    {sending === c.n && (
                      <SendForm
                        report={report}
                        checkin={c}
                        defaultMessage={data.default_message}
                        errorText={errorText}
                        onCancel={() => setSending(null)}
                        onSent={(next) => done(next, t('checkins.sent'))}
                      />
                    )}
                  </li>
                ))}
              </ol>
            )}

            {canManage && !stopped && (anyOpen || checkins.length === 0) && (
              stopping ? (
                <StopForm
                  report={report}
                  errorText={errorText}
                  onCancel={() => setStopping(false)}
                  onStopped={(next) => done(next, t('checkins.stoppedToast'))}
                />
              ) : (
                <div className="flex justify-end">
                  <Button size="small" variant="ghost" startIcon={Square} onClick={() => setStopping(true)}>
                    {t('checkins.stop')}
                  </Button>
                </div>
              )
            )}
          </>
        )}
      </Card.Content>
    </Card>
  );
};

/** When it is or was due, and what happened to it. */
const CheckinDates = ({ c }) => {
  const { t } = useTranslation('cases');
  const lines = [];
  if (c.due_at) {
    const key = OPEN.includes(c.status) ? 'checkins.dueOn' : ['skipped', 'cancelled'].includes(c.status) ? 'checkins.plannedFor' : 'checkins.wasDue';
    lines.push(t(key, { date: formatWhen(c.due_at, { time: false }) }));
  }
  if (c.reminded_at && OPEN.includes(c.status)) lines.push(t('checkins.remindedOn', { date: formatWhen(c.reminded_at) }));
  if (c.sent_at) {
    const name = personName(c.sent_by);
    lines.push(name ? t('checkins.sentByOn', { name, date: formatWhen(c.sent_at) }) : t('checkins.sentOn', { date: formatWhen(c.sent_at) }));
  }
  if (c.replied_at) lines.push(t('checkins.repliedOn', { date: formatWhen(c.replied_at) }));
  if (c.skipped_at) lines.push(t('checkins.skippedOn', { date: formatWhen(c.skipped_at, { time: false }) }));
  if (c.cancelled_at) lines.push(t('checkins.cancelledOn', { date: formatWhen(c.cancelled_at, { time: false }) }));
  if (!lines.length) return null;
  return <p className="text-xs text-ink-muted">{lines.join(' · ')}</p>;
};

const SendForm = ({ report, checkin, defaultMessage, errorText, onCancel, onSent }) => {
  const { t } = useTranslation('cases');
  const original = defaultMessage?.content || '';
  const [content, setContent] = useState(original);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!content.trim()) return setError(t('checkins.messageRequired'));
    setBusy(true);
    setError(null);
    try {
      // Unchanged: let the server send its default (in the reporter's language).
      const edited = content.trim() !== original.trim();
      onSent(await reportsAPI.sendCheckin(report.id, checkin.n, edited ? content.trim() : null));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-line bg-sunken p-3" noValidate>
      <Textarea
        label={t('checkins.message')}
        value={content}
        onChange={(e) => {
          setContent(e.target.value.slice(0, CONTENT_MAX));
          setError(null);
        }}
        maxLength={CONTENT_MAX}
        rows={5}
        required
        dir="auto"
        autoFocus
        helperText={t('checkins.messageHint')}
      />
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={onCancel} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" size="small" startIcon={Send} isLoading={busy}>
          {t('checkins.sendNow')}
        </Button>
      </div>
    </form>
  );
};

const StopForm = ({ report, errorText, onCancel, onStopped }) => {
  const { t } = useTranslation('cases');
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < REASON_MIN) return setFieldError(t('checkins.reasonShort', { min: REASON_MIN }));
    setBusy(true);
    setError(null);
    try {
      onStopped(await reportsAPI.stopCheckins(report.id, reason.trim()));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-line bg-sunken p-3" noValidate>
      <p className="text-sm text-ink-secondary">{t('checkins.stopIntro')}</p>
      <Textarea
        label={t('checkins.reason')}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value.slice(0, REASON_MAX));
          setFieldError(null);
        }}
        maxLength={REASON_MAX}
        rows={2}
        required
        dir="auto"
        autoFocus
        error={fieldError}
      />
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={onCancel} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" variant="danger" size="small" isLoading={busy}>
          {t('checkins.stopConfirm')}
        </Button>
      </div>
    </form>
  );
};

export default CheckinsCard;
