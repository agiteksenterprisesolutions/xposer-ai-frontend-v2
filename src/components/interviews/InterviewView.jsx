// src/components/interviews/InterviewView.jsx
//
// One interview (XPAI-165). A draft can be edited, have files attached, be
// finalised or (with no files) deleted. A final one is read-only: later
// corrections and files are addenda. Files open with View or Download, which
// the custody log records separately.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Download, Eye, FileText, Lock, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Alert from '../ui/Alert';
import { Textarea } from '../ui/Input';
import { interviewsAPI, MAX_INTERVIEW_FILES } from '../../api/interviews';
import { ATTACHMENT_ACCEPT, isAllowedAttachment, isAllowedAttachmentSize } from '../../utils/attachments';
import { interviewErrorText, pickLang } from '../../utils/interviews';
import { formatDateTime, formatFileSize } from '../../utils/formatters';

const FileRow = ({ file, reportId, interviewId }) => {
  const { t } = useTranslation('cases');
  const [opening, setOpening] = useState(null);
  const open = async (purpose) => {
    setOpening(purpose);
    try {
      const result = await interviewsAPI.fileUrl(reportId, interviewId, file.key, purpose);
      if (result?.download_url) window.open(result.download_url, '_blank', 'noopener,noreferrer');
      else toast.error(t('detail.downloadUnavailable'));
    } catch (err) {
      toast.error(interviewErrorText(t, err));
    } finally {
      setOpening(null);
    }
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
      <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
        <FileText className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        <span className="truncate" dir="auto">{file.filename}</span>
        {file.size != null && <span className="shrink-0 text-xs text-ink-muted">{formatFileSize(file.size)}</span>}
      </span>
      <span className="flex gap-1">
        <Button variant="ghost" size="small" startIcon={Eye} isLoading={opening === 'view'} onClick={() => open('view')}
          aria-label={t('interviews.file.viewAria', { name: file.filename })}>
          {t('interviews.file.view')}
        </Button>
        <Button variant="ghost" size="small" startIcon={Download} isLoading={opening === 'download'} onClick={() => open('download')}
          aria-label={t('interviews.file.downloadAria', { name: file.filename })}>
          {t('interviews.file.download')}
        </Button>
      </span>
    </li>
  );
};

const InterviewView = ({ interview, reportId, canManage, onChanged, onEdit, onClose }) => {
  const { t, i18n } = useTranslation('cases');
  const ui = i18n.language?.startsWith('ar') ? 'ar' : 'en';
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null); // 'finalise' | 'delete'
  const [addendum, setAddendum] = useState(null); // text while adding
  const [addendumError, setAddendumError] = useState(null);
  const [error, setError] = useState(null);
  const confirmRef = useRef(null);
  // The question appears below the actions: take focus there.
  useEffect(() => {
    if (confirm) confirmRef.current?.focus();
  }, [confirm]);

  if (!interview) return null;
  const final = interview.status === 'final';
  const sections = interview.template?.sections || [];
  const ownFiles = (interview.files || []).filter((f) => !f.addendum_id);
  const filesOf = (addendumId) => (interview.files || []).filter((f) => f.addendum_id === addendumId);

  const run = async (kind, fn, success) => {
    setBusy(kind);
    setError(null);
    try {
      const result = await fn();
      if (success) toast.success(success);
      onChanged(result);
      return true;
    } catch (err) {
      setError(interviewErrorText(t, err));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const attach = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    const bad = files.find((f) => !isAllowedAttachment(f) || !isAllowedAttachmentSize(f));
    if (bad) {
      setError(t('interviews.file.refused', { name: bad.name }));
      return;
    }
    if (ownFiles.length + files.length > MAX_INTERVIEW_FILES && !final) {
      setError(t('interviews.errors.too_many_files'));
      return;
    }
    await run('upload', () => interviewsAPI.uploadFiles(reportId, interview.id, files), final ? t('interviews.toast.filesAddendum') : t('interviews.toast.filesAdded'));
  };

  const saveAddendum = async () => {
    const text = (addendum || '').trim();
    if (text.length < 3) {
      setAddendumError(t('interviews.addenda.tooShort'));
      return;
    }
    const done = await run('addendum', () => interviewsAPI.addAddendum(reportId, interview.id, text), t('interviews.toast.addendum'));
    if (done) setAddendum(null);
  };

  const finalise = async () => {
    const done = await run('finalise', () => interviewsAPI.finalise(reportId, interview.id), t('interviews.toast.finalised'));
    setConfirm(null);
    return done;
  };

  const remove = async () => {
    const done = await run('delete', () => interviewsAPI.remove(reportId, interview.id), t('interviews.toast.deleted'));
    setConfirm(null);
    if (done) {
      onChanged(null, { deleted: interview.id });
      onClose();
    }
  };

  const heldLabel = formatDateTime(interview.held_at);

  return (
    <Modal
      isOpen
      onClose={busy ? () => {} : onClose}
      title={t('interviews.view.title', { date: heldLabel })}
      size="xlarge"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={final ? 'success' : 'warning'} size="small" dot>
            {final ? t('interviews.status.final') : t('interviews.status.draft')}
          </Badge>
          <span className="text-sm text-ink-secondary" dir="auto">{pickLang(interview.template?.name, ui)}</span>
          {final && (
            <span className="flex items-center gap-1 text-xs text-ink-muted">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {t('interviews.view.finalisedBy', { date: formatDateTime(interview.finalised_at), name: interview.finalised_by?.name || t('interviews.someone') })}
            </span>
          )}
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-ink-muted">{t('interviews.form.heldAt')}</dt>
          <dd className="text-ink">{heldLabel}</dd>
          {interview.location && (
            <>
              <dt className="text-ink-muted">{t('interviews.form.location')}</dt>
              <dd className="text-ink" dir="auto">{interview.location}</dd>
            </>
          )}
          <dt className="text-ink-muted">{t('interviews.form.language')}</dt>
          <dd className="text-ink">{t(`interviews.lang.${interview.language}`, { defaultValue: interview.language })}</dd>
          <dt className="text-ink-muted">{t('interviews.form.attendees')}</dt>
          <dd className="text-ink">
            <ul className="space-y-0.5">
              {(interview.attendees || []).map((a, i) => (
                <li key={i}>
                  <span dir="auto">{a.name}</span>
                  <span className="ms-1.5 text-xs text-ink-muted">{t(`interviews.parts.${a.part}`, { defaultValue: a.part })}</span>
                </li>
              ))}
            </ul>
          </dd>
        </dl>

        <div className="space-y-4 border-t border-line-subtle pt-4">
          {sections.map((section) => (
            <section key={section.key}>
              <h3 className="text-sm font-semibold text-ink" dir="auto">{pickLang(section.title, ui)}</h3>
              {interview.sections?.[section.key] ? (
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink-secondary" lang={interview.language} dir="auto">
                  {interview.sections[section.key]}
                </p>
              ) : (
                <p className="mt-1 text-sm text-ink-subtle">{t('interviews.view.notRecorded')}</p>
              )}
            </section>
          ))}
        </div>

        <div className="space-y-2 border-t border-line-subtle pt-4">
          <h3 className="text-sm font-semibold text-ink">{t('interviews.view.files')}</h3>
          {ownFiles.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('interviews.view.noFiles')}</p>
          ) : (
            <ul className="space-y-2">
              {ownFiles.map((f) => <FileRow key={f.key} file={f} reportId={reportId} interviewId={interview.id} />)}
            </ul>
          )}
        </div>

        {final && (
          <div className="space-y-2 border-t border-line-subtle pt-4">
            <h3 className="text-sm font-semibold text-ink">{t('interviews.addenda.title')}</h3>
            {(interview.addenda || []).length === 0 && <p className="text-sm text-ink-muted">{t('interviews.addenda.none')}</p>}
            <ol className="space-y-2">
              {(interview.addenda || []).map((a) => (
                <li key={a.id} className="rounded-lg border border-line px-3 py-2">
                  <p className="text-xs text-ink-muted">{t('interviews.addenda.by', { date: formatDateTime(a.added_at), name: a.added_by?.name || t('interviews.someone') })}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-ink" dir="auto">{a.text}</p>
                  {filesOf(a.id).length > 0 && (
                    <ul className="mt-2 space-y-2">
                      {filesOf(a.id).map((f) => <FileRow key={f.key} file={f} reportId={reportId} interviewId={interview.id} />)}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
            {canManage && addendum !== null && (
              <div className="space-y-2">
                <Textarea
                  label={t('interviews.addenda.text')}
                  value={addendum}
                  onChange={(e) => {
                    setAddendum(e.target.value);
                    setAddendumError(null);
                  }}
                  rows={3}
                  maxLength={20000}
                  error={addendumError}
                  dir="auto"
                />
                <div className="flex gap-2">
                  <Button size="small" onClick={saveAddendum} isLoading={busy === 'addendum'}>{t('interviews.addenda.save')}</Button>
                  <Button size="small" variant="ghost" onClick={() => setAddendum(null)} disabled={busy === 'addendum'}>{t('common:actions.cancel')}</Button>
                </div>
              </div>
            )}
          </div>
        )}

        {canManage && (
          <div className="flex flex-wrap gap-2 border-t border-line-subtle pt-4">
            <input ref={fileInput} type="file" multiple accept={ATTACHMENT_ACCEPT} className="hidden" onChange={attach} tabIndex={-1} aria-hidden="true" />
            {!final && (
              <>
                <Button size="small" variant="secondary" startIcon={Pencil} onClick={() => onEdit(interview)} disabled={Boolean(busy)}>
                  {t('interviews.actions.edit')}
                </Button>
                <Button size="small" startIcon={Lock} onClick={() => setConfirm('finalise')} disabled={Boolean(busy)}>
                  {t('interviews.actions.finalise')}
                </Button>
              </>
            )}
            {final && addendum === null && (
              <Button size="small" variant="secondary" startIcon={Plus} onClick={() => setAddendum('')} disabled={Boolean(busy)}>
                {t('interviews.addenda.add')}
              </Button>
            )}
            <Button size="small" variant="secondary" startIcon={Paperclip} onClick={() => fileInput.current?.click()} isLoading={busy === 'upload'} disabled={Boolean(busy)}>
              {final ? t('interviews.actions.attachAddendum') : t('interviews.actions.attach')}
            </Button>
            {!final && (
              <Button
                size="small"
                variant="ghost"
                startIcon={Trash2}
                onClick={() => setConfirm('delete')}
                disabled={Boolean(busy) || ownFiles.length > 0}
                title={ownFiles.length > 0 ? t('interviews.errors.interview_has_files') : undefined}
              >
                {t('interviews.actions.delete')}
              </Button>
            )}
          </div>
        )}
        {canManage && !final && ownFiles.length > 0 && <p className="text-xs text-ink-muted">{t('interviews.errors.interview_has_files')}</p>}

        {/* Asked here rather than in a second dialog. */}
        {confirm && (
          <div ref={confirmRef} tabIndex={-1} role="group" aria-labelledby="interview-confirm-title" aria-describedby="interview-confirm-body"
            className={`rounded-lg border px-4 py-3 outline-none focus:ring-2 focus:ring-accent-ring ${confirm === 'delete' ? 'border-danger-line bg-danger-soft' : 'border-warning-line bg-warning-soft'}`}>
            <p id="interview-confirm-title" className="text-sm font-semibold text-ink">
              {confirm === 'delete' ? t('interviews.confirm.deleteTitle') : t('interviews.confirm.finaliseTitle')}
            </p>
            <p id="interview-confirm-body" className="mt-1 text-sm text-ink-secondary">
              {confirm === 'delete' ? t('interviews.confirm.deleteBody') : t('interviews.confirm.finaliseBody')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {confirm === 'delete' ? (
                <Button size="small" variant="danger" onClick={remove} isLoading={busy === 'delete'}>{t('interviews.actions.delete')}</Button>
              ) : (
                <Button size="small" onClick={finalise} isLoading={busy === 'finalise'}>{t('interviews.actions.finalise')}</Button>
              )}
              <Button size="small" variant="secondary" onClick={() => setConfirm(null)} disabled={Boolean(busy)}>{t('common:actions.cancel')}</Button>
            </div>
          </div>
        )}
      </div>

    </Modal>
  );
};

export default InterviewView;
