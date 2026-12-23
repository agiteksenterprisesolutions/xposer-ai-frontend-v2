// src/components/reports/RequestInfoModal.jsx
//
// "Request information" on a case (XPAI-211): asks the reporter for more
// information, either with the organization's standard wording (the
// request_information template, in the case's language) or in the staff
// member's own words, with an optional reply-by date. It counts as
// acknowledging the case.
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { errorSummary } from '../../utils/errors';

const KNOWN_ERRORS = ['case_closed', 'disposed', 'message_failed'];
const today = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const RequestInfoModal = ({ isOpen, onClose, report, onSent }) => {
  const { t } = useTranslation('cases');
  const groupId = useId();
  const dateId = useId();
  const [mode, setMode] = useState('template');
  const [content, setContent] = useState('');
  const [replyBy, setReplyBy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [contentError, setContentError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode('template');
    setContent('');
    setReplyBy('');
    setError(null);
    setContentError(null);
  }, [isOpen]);

  const send = async () => {
    if (mode === 'own' && !content.trim()) {
      setContentError(t('requestInfo.contentRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await reportsAPI.requestInformation(report.id, {
        content: mode === 'own' ? content.trim() : undefined,
        replyBy: replyBy || undefined,
      });
      toast.success(t('requestInfo.sent'));
      onSent?.();
      onClose();
    } catch (err) {
      const code = err?.response?.data?.detail?.code || err?.response?.data?.code;
      setError(KNOWN_ERRORS.includes(code) ? t(`requestInfo.errors.${code}`) : errorSummary(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? () => {} : onClose}
      title={t('requestInfo.title')}
      size="medium"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button onClick={send} isLoading={busy}>
            {t('requestInfo.send')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-secondary">{t('requestInfo.intro')}</p>
        {error && <Alert variant="error">{error}</Alert>}

        <div role="radiogroup" aria-labelledby={groupId} className="space-y-2">
          <p id={groupId} className="text-sm font-medium text-ink">{t('requestInfo.wording')}</p>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-ink-secondary">
            <input
              type="radio"
              name={`${groupId}-mode`}
              className="mt-0.5 text-accent-fg focus:ring-accent-ring"
              checked={mode === 'template'}
              onChange={() => setMode('template')}
            />
            <span>
              <span className="font-medium text-ink">{t('requestInfo.standard')}</span>
              <span className="block text-xs text-ink-muted">{t('requestInfo.standardHint')}</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-ink-secondary">
            <input
              type="radio"
              name={`${groupId}-mode`}
              className="mt-0.5 text-accent-fg focus:ring-accent-ring"
              checked={mode === 'own'}
              onChange={() => setMode('own')}
            />
            <span className="font-medium text-ink">{t('requestInfo.own')}</span>
          </label>
        </div>

        {mode === 'own' && (
          <Textarea
            label={t('requestInfo.content')}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setContentError(null);
            }}
            rows={5}
            maxLength={5000}
            dir="auto"
            error={contentError}
            required
          />
        )}

        <div>
          <label htmlFor={dateId} className="mb-1 block text-sm font-medium text-ink">
            {t('requestInfo.replyBy')}
          </label>
          <input
            id={dateId}
            type="date"
            min={today()}
            value={replyBy}
            onChange={(e) => setReplyBy(e.target.value)}
            aria-describedby={`${dateId}-hint`}
            className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring"
          />
          <p id={`${dateId}-hint`} className="mt-1 text-xs text-ink-muted">{t('requestInfo.replyByHint')}</p>
        </div>
      </div>
    </Modal>
  );
};

export default RequestInfoModal;
