// src/components/interviews/InterviewEditor.jsx
//
// New interview or edit a draft (XPAI-165). A new one starts by picking a
// template; the interview keeps its own copy of it. One text area per
// template section, with the section's guidance above it.
import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Plus, X } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Input, { Select } from '../ui/Input';
import { interviewsAPI, ATTENDEE_PARTS } from '../../api/interviews';
import { interviewErrorText, pickLang, toLocalInput } from '../../utils/interviews';

const emptyAttendee = (part = 'interviewee') => ({ name: '', part });

const InterviewEditor = ({ isOpen, onClose, reportId, interview = null, templates = [], onSaved }) => {
  const { t, i18n } = useTranslation('cases');
  const ui = i18n.language?.startsWith('ar') ? 'ar' : 'en';
  const editing = Boolean(interview);
  const ids = useId();
  const [templateId, setTemplateId] = useState('');
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setError(null);
    if (interview) {
      setTemplateId(interview.template?.id || '');
      setForm({
        held_at: toLocalInput(interview.held_at),
        location: interview.location || '',
        language: interview.language || 'en',
        attendees: interview.attendees?.length ? interview.attendees.map((a) => ({ ...a })) : [emptyAttendee('interviewer'), emptyAttendee()],
        sections: { ...(interview.sections || {}) },
      });
    } else {
      setTemplateId(templates[0]?.id || 'default');
      setForm({
        held_at: toLocalInput(new Date().toISOString()),
        location: '',
        language: ui,
        attendees: [emptyAttendee('interviewer'), emptyAttendee()],
        sections: {},
      });
    }
  }, [isOpen, interview, templates, ui]);

  // The sections to fill: the interview's own copy when editing.
  const template = useMemo(
    () => (editing ? interview.template : templates.find((tpl) => tpl.id === templateId)) || null,
    [editing, interview, templates, templateId],
  );
  const sections = template?.sections || [];

  if (!form) return null;

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setError(null);
  };
  const setAttendee = (i, changes) =>
    set('attendees', form.attendees.map((a, j) => (j === i ? { ...a, ...changes } : a)));
  const setSection = (key, text) => set('sections', { ...form.sections, [key]: text });

  const save = async () => {
    const next = {};
    if (!form.held_at) next.held_at = t('interviews.form.heldAtRequired');
    const attendees = form.attendees.map((a) => ({ name: a.name.trim(), part: a.part })).filter((a) => a.name);
    if (!attendees.length) next.attendees = t('interviews.form.attendeesRequired');
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    // Only sections with text are stored.
    const texts = Object.fromEntries(
      sections.map((s) => [s.key, (form.sections[s.key] || '').trim()]).filter(([, text]) => text),
    );
    const body = {
      held_at: new Date(form.held_at).toISOString(),
      location: form.location.trim() || null,
      language: form.language,
      attendees,
      sections: texts,
    };
    setSaving(true);
    try {
      const saved = editing
        ? await interviewsAPI.update(reportId, interview.id, body)
        : await interviewsAPI.create(reportId, { template_id: templateId, ...body });
      toast.success(editing ? t('interviews.toast.saved') : t('interviews.toast.created'));
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(interviewErrorText(t, err));
    } finally {
      setSaving(false);
    }
  };

  const groupId = `${ids}-attendees`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title={editing ? t('interviews.form.editTitle') : t('interviews.form.newTitle')}
      size="xlarge"
      closeOnOverlayClick={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t('common:actions.cancel')}</Button>
          <Button onClick={save} isLoading={saving}>{t('interviews.form.saveDraft')}</Button>
        </div>
      }
    >
      <div className="space-y-5">
        <p className="text-sm text-ink-muted">{t('interviews.form.intro')}</p>
        {error && <Alert variant="error">{error}</Alert>}

        {!editing && (
          <Select
            label={t('interviews.form.template')}
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            helperText={t('interviews.form.templateHint')}
          >
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>{pickLang(tpl.name, ui)}</option>
            ))}
          </Select>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={`${ids}-held`} className="mb-1 block text-sm font-medium text-ink">{t('interviews.form.heldAt')}</label>
            <input
              id={`${ids}-held`}
              type="datetime-local"
              value={form.held_at}
              onChange={(e) => set('held_at', e.target.value)}
              required
              aria-invalid={errors.held_at ? 'true' : undefined}
              aria-describedby={errors.held_at ? `${ids}-held-error` : undefined}
              className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring ${errors.held_at ? 'border-danger-line' : 'border-line-strong'}`}
            />
            {errors.held_at && <p id={`${ids}-held-error`} className="mt-1 text-xs text-danger-fg">{errors.held_at}</p>}
          </div>
          <Input label={t('interviews.form.location')} value={form.location} onChange={(e) => set('location', e.target.value)} maxLength={300} dir="auto" />
          <Select label={t('interviews.form.language')} value={form.language} onChange={(e) => set('language', e.target.value)}>
            <option value="en">{t('interviews.lang.en')}</option>
            <option value="ar">{t('interviews.lang.ar')}</option>
          </Select>
        </div>

        <fieldset className="space-y-2" aria-describedby={errors.attendees ? `${groupId}-error` : undefined}>
          <legend id={groupId} className="text-sm font-medium text-ink">{t('interviews.form.attendees')}</legend>
          {form.attendees.map((a, i) => (
            <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="sm:flex-1">
                <Input
                  label={t('interviews.form.attendeeName', { n: i + 1 })}
                  value={a.name}
                  onChange={(e) => setAttendee(i, { name: e.target.value })}
                  maxLength={200}
                  dir="auto"
                />
              </div>
              <div className="sm:w-56">
                <Select label={t('interviews.form.attendeePart', { n: i + 1 })} value={a.part} onChange={(e) => setAttendee(i, { part: e.target.value })}>
                  {ATTENDEE_PARTS.map((part) => (
                    <option key={part} value={part}>{t(`interviews.parts.${part}`)}</option>
                  ))}
                </Select>
              </div>
              <Button
                variant="ghost"
                size="small"
                aria-label={t('interviews.form.removeAttendee', { n: i + 1 })}
                onClick={() => set('attendees', form.attendees.filter((_, j) => j !== i))}
                disabled={form.attendees.length <= 1}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          {errors.attendees && <p id={`${groupId}-error`} className="text-xs text-danger-fg">{errors.attendees}</p>}
          <Button variant="ghost" size="small" startIcon={Plus} onClick={() => set('attendees', [...form.attendees, emptyAttendee('witness')])}>
            {t('interviews.form.addAttendee')}
          </Button>
        </fieldset>

        <div className="space-y-4 border-t border-line-subtle pt-4">
          {sections.map((section) => {
            const guidance = pickLang(section.guidance, form.language);
            const guidanceId = `${ids}-${section.key}-guidance`;
            return (
              <div key={section.key}>
                <label htmlFor={`${ids}-${section.key}`} className="mb-1 block text-sm font-semibold text-ink" dir="auto">
                  {pickLang(section.title, ui)}
                </label>
                {guidance && (
                  <p id={guidanceId} className="mb-2 whitespace-pre-wrap rounded-lg bg-subtle px-3 py-2 text-xs text-ink-secondary" lang={form.language} dir="auto">
                    {guidance}
                  </p>
                )}
                <textarea
                  id={`${ids}-${section.key}`}
                  rows={5}
                  value={form.sections[section.key] || ''}
                  onChange={(e) => setSection(section.key, e.target.value)}
                  aria-describedby={guidance ? guidanceId : undefined}
                  lang={form.language}
                  dir="auto"
                  className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring"
                />
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};

export default InterviewEditor;
