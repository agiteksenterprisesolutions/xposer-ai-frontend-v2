// src/pages/staff/LogReport.jsx
//
// "Log a report" (XPAI-119, MANUAL_ENTRY.md): staff type in a report that came
// by post, in person, by a phone call taken by a person, or from a partner
// hotline, and attach the scans. One call, POST /reports/manual; from then on
// the case is routed, assigned and timed like a portal report. SLA clocks run
// from the date received, not from when it is typed in.
//
// Needs case:manual_entry and nothing else: an intake officer can log a case
// they will never see. An entity admin always logs for their own entity, so
// the entity picker is hidden for them; it also stays hidden for anyone who
// can't list entities (the case is then logged at organization level).
//
// A follow-up code (report number and password for the reporter) is shown
// once on the confirmation screen and can't be fetched again.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Copy, Download, FileText, Paperclip, Trash2 } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import Input, { Select, Textarea } from '../../components/ui/Input';
import QuestionField from '../../components/forms/QuestionField';
import { reportsAPI } from '../../api/reports';
import { reportTypesAPI } from '../../api/reportTypes';
import { entitiesAPI } from '../../api/entities';
import { localized, organizationAPI } from '../../api/jurisdiction';
import { useAuthStore } from '../../store/authStore';
import { useCan } from '../../hooks/useCan';
import { ACCESS, PERM } from '../../utils/permissions';
import { casePath } from '../../utils/navigation';
import { isShown } from '../../utils/conditionalLogic';
import { defaultCurrencyFor, optionValue, questionKind, toAmountPayload } from '../../utils/reportTypes';
import { MANUAL_CHANNELS } from '../../utils/operational';
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_FILES, attachmentHint, validateAttachments } from '../../utils/attachments';
import { answerErrors, describeError } from '../../utils/errors';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCredentialsFile } from '../../utils/credentials';
import { localNow } from '../../utils/answerDates';
import { contentLang } from '../../utils/contentLang';
import { toast } from 'react-toastify';

const MAX_DAYS_BACK = 365;
const ELECTION = 'anonymity_election';
// Codes with their own sentence; anything else shows the server's message.
const KNOWN_CODES = [
  'received_in_future',
  'received_too_old',
  'invalid_report_type',
  'named_not_anonymous',
  'anonymous_not_allowed',
  'anonymous_election_not_allowed',
  'too_many_files',
  'entity_scope',
];

const daysAgo = (days) => {
  const d = new Date(Date.now() - days * 86400000 - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().split('T')[0];
};

const isBlank = (value) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

const typeName = (type) => localized(type?.name) || type?.code || '';

/**
 * The identity question follows the mode chosen above it: anonymous offers only
 * "anonymous", named offers everything else. Otherwise the server refuses the
 * pair (named_not_anonymous).
 */
const electionFor = (question, mode) => {
  if (question.name !== ELECTION) return question;
  const options = (question.options || []).filter((o) =>
    mode === 'anonymous' ? optionValue(o) === 'anonymous' : optionValue(o) !== 'anonymous',
  );
  return { ...question, options: options.length ? options : question.options };
};

const emptyForm = () => ({
  channel: '',
  receivedDate: '',
  receivedTime: '',
  entityCode: '',
  typeId: '',
  mode: 'anonymous',
  name: '',
  email: '',
  phone: '',
  title: '',
  description: '',
  followUp: true,
  aiOptOut: false,
});

const LogReport = () => {
  const { t } = useTranslation('cases');
  const user = useAuthStore((state) => state.user);
  const can = useCan();
  const orgSlug = user?.organization_slug;
  // An entity admin always files for their own entity (MANUAL_ENTRY.md §1).
  const ownEntityOnly = can(PERM.entityManageOwn);

  const [form, setForm] = useState(emptyForm);
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState([]);
  const [types, setTypes] = useState(null);
  const [typesError, setTypesError] = useState(null);
  const [entities, setEntities] = useState([]);
  const [organization, setOrganization] = useState(null);
  const [errors, setErrors] = useState({});
  const [answerErrs, setAnswerErrs] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);

  // Active types, as the portal lists them; works without report_type:read.
  const loadTypes = useCallback(() => {
    setTypesError(null);
    reportTypesAPI
      .getReportTypes(true, true, orgSlug)
      .then((list) => setTypes([...list].sort((a, b) => typeName(a).localeCompare(typeName(b)))))
      .catch((err) => setTypesError(describeError(err).summary));
  }, [orgSlug]);
  useEffect(loadTypes, [loadTypes]);

  useEffect(() => {
    if (ownEntityOnly) return;
    entitiesAPI
      .list()
      .then((list) => setEntities(list.filter((e) => e?.code && e.is_active !== false)))
      .catch(() => setEntities([]));
  }, [ownEntityOnly]);

  useEffect(() => {
    if (!orgSlug) return;
    organizationAPI.bySlug(orgSlug).then(setOrganization).catch(() => {});
  }, [orgSlug]);

  const type = useMemo(() => (types || []).find((x) => String(x.id) === String(form.typeId)) || null, [types, form.typeId]);
  const anonymousAllowed = type?.allows_anonymous !== false;

  // A type that refuses anonymous reports switches the entry to named.
  useEffect(() => {
    if (!anonymousAllowed && form.mode === 'anonymous') setForm((f) => ({ ...f, mode: 'named' }));
  }, [anonymousAllowed, form.mode]);

  // Keep the identity answer in step with the mode.
  useEffect(() => {
    setAnswers((a) => {
      const current = a[ELECTION];
      if (form.mode === 'anonymous' && current !== 'anonymous') return { ...a, [ELECTION]: 'anonymous' };
      if (form.mode === 'named' && (isBlank(current) || current === 'anonymous')) return { ...a, [ELECTION]: 'named' };
      return a;
    });
  }, [form.mode, form.typeId]);

  const set = (field) => (eventOrValue) => {
    const value = eventOrValue?.target ? (eventOrValue.target.type === 'checkbox' ? eventOrValue.target.checked : eventOrValue.target.value) : eventOrValue;
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const visibleSections = useMemo(
    () => (type?.sections || []).filter((section) => isShown(section, answers)),
    [type, answers],
  );
  const visibleQuestions = useMemo(
    () =>
      visibleSections.flatMap((section) =>
        (section.questions || []).filter((q) => questionKind(q) !== 'file' && isShown(q, answers)),
      ),
    [visibleSections, answers],
  );
  const hasFileQuestions = useMemo(
    () => (type?.sections || []).some((s) => (s.questions || []).some((q) => questionKind(q) === 'file')),
    [type],
  );

  const addFiles = (list) => {
    const picked = Array.from(list || []);
    if (!picked.length) return;
    const check = validateAttachments(picked, files.length);
    const problems = Array.isArray(check?.errors) ? check.errors : [];
    const accepted = Array.isArray(check?.valid) ? check.valid : problems.length ? [] : picked;
    if (problems.length) setErrors((e) => ({ ...e, files: problems.join(' ') }));
    else setErrors((e) => ({ ...e, files: undefined }));
    setFiles((f) => [...f, ...accepted].slice(0, ATTACHMENT_MAX_FILES));
  };

  const validate = () => {
    const next = {};
    if (!form.channel) next.channel = t('manual.errors.channel');
    if (!form.receivedDate) next.receivedDate = t('manual.errors.receivedDate');
    else {
      const when = new Date(`${form.receivedDate}T${form.receivedTime || '00:00'}`);
      if (when.getTime() > Date.now()) next.receivedDate = t('manual.errors.received_in_future');
      else if (form.receivedDate < daysAgo(MAX_DAYS_BACK)) next.receivedDate = t('manual.errors.received_too_old');
    }
    if (!form.typeId) next.typeId = t('manual.errors.type');
    if (form.mode === 'named' && !form.name.trim()) next.name = t('manual.errors.name');
    const missing = {};
    visibleQuestions.forEach((q) => {
      if (q.required && isBlank(answers[q.name])) missing[q.name] = t('manual.errors.required');
    });
    return { next, missing };
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const { next, missing } = validate();
    setErrors(next);
    setAnswerErrs(missing);
    if (Object.keys(next).length || Object.keys(missing).length) {
      setFormError(t('manual.errors.fix'));
      return;
    }

    // Only questions on screen are sent; a hidden one is omitted, not blank.
    const sent = {};
    visibleQuestions.forEach((q) => {
      const value = answers[q.name];
      if (!isBlank(value)) sent[q.name] = toAmountPayload(value);
    });
    const data = {
      channel: form.channel,
      // Local date and time → UTC; the server stores UTC.
      received_at: new Date(`${form.receivedDate}T${form.receivedTime || '00:00'}`).toISOString(),
      report_type_id: form.typeId,
      mode: form.mode,
      answers: sent,
      follow_up_code: Boolean(form.followUp),
      ai_opt_out: Boolean(form.aiOptOut),
    };
    if (!ownEntityOnly && form.entityCode) data.entity_code = form.entityCode;
    if (form.mode === 'named') {
      data.reporter = { name: form.name.trim() };
      if (form.email.trim()) data.reporter.email = form.email.trim();
      if (form.phone.trim()) data.reporter.phone = form.phone.trim();
    }
    if (form.title.trim()) data.title = form.title.trim();
    if (form.description.trim()) data.description = form.description.trim();

    setSaving(true);
    setProgress(0);
    try {
      const response = await reportsAPI.logManualReport(data, files, files.length ? setProgress : null);
      setResult({ ...response, typeName: typeName(type) });
      window.scrollTo({ top: 0 });
    } catch (err) {
      const { code, summary, status } = describeError(err);
      const fromAnswers = answerErrors(err);
      if (fromAnswers && Object.keys(fromAnswers.fields).length) {
        // invalid_data names top-level fields; invalid_answers names questions.
        const top = {};
        const byQuestion = {};
        Object.entries(fromAnswers.fields).forEach(([field, message]) => {
          const key = field.replace(/^answers\./, '');
          if (['channel', 'received_at', 'report_type_id', 'reporter', 'reporter.name', 'reporter.email', 'reporter.phone'].includes(field)) {
            const map = { received_at: 'receivedDate', report_type_id: 'typeId', reporter: 'name', 'reporter.name': 'name', 'reporter.email': 'email', 'reporter.phone': 'phone' };
            top[map[field] || field] = message;
          } else byQuestion[key] = message;
        });
        setErrors(top);
        setAnswerErrs(byQuestion);
      }
      if (code === 'received_in_future' || code === 'received_too_old') setErrors((e) => ({ ...e, receivedDate: t(`manual.errors.${code}`) }));
      if (code === 'anonymous_not_allowed') setForm((f) => ({ ...f, mode: 'named' }));
      setFormError(
        KNOWN_CODES.includes(code)
          ? t(`manual.errors.${code}`)
          : status === 413
            ? t('manual.errors.tooLarge')
            : summary || fromAnswers?.summary,
      );
    } finally {
      setSaving(false);
    }
  };

  const restart = () => {
    setForm(emptyForm());
    setAnswers({});
    setFiles([]);
    setErrors({});
    setAnswerErrs({});
    setFormError(null);
    setResult(null);
  };

  if (result) {
    return <Logged result={result} orgSlug={orgSlug} canOpen={can(ACCESS.caseReports)} onAnother={restart} />;
  }

  const now = localNow();
  const today = now.split('T')[0];
  // Money questions start in the chosen entity's currency, else the
  // organization's (XPAI-88).
  const entityCurrency = entities.find((e) => e.code === form.entityCode)?.currency || null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">{t('manual.title')}</h1>
        <p className="text-sm text-ink-muted">{t('manual.intro')}</p>
      </header>

      <form onSubmit={submit} noValidate className="space-y-6">
        {/* How and when it arrived */}
        <Card>
          <Card.Header>
            <Card.Title>{t('manual.arrival')}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-4">
            <ChannelChoice value={form.channel} onChange={set('channel')} error={errors.channel} t={t} />
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label={t('manual.receivedDate')}
                  type="date"
                  value={form.receivedDate}
                  onChange={set('receivedDate')}
                  min={daysAgo(MAX_DAYS_BACK)}
                  max={today}
                  required
                  error={errors.receivedDate}
                />
                <Input
                  label={t('manual.receivedTime')}
                  type="time"
                  value={form.receivedTime}
                  onChange={set('receivedTime')}
                  max={form.receivedDate === today ? now.slice(11, 16) : undefined}
                  helperText={t('manual.receivedTimeHint')}
                />
              </div>
              <p className="text-xs text-ink-muted">{t('manual.receivedHint')}</p>
            </div>
          </Card.Content>
        </Card>

        {/* What it is about */}
        <Card>
          <Card.Header>
            <Card.Title>{t('manual.about')}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-4">
            {typesError ? (
              <Alert variant="error" title={t('manual.typesFailed')}>
                {typesError}{' '}
                <Button type="button" variant="ghost" size="small" onClick={loadTypes}>
                  {t('common:actions.retry')}
                </Button>
              </Alert>
            ) : !types ? (
              <Skeleton className="h-12 w-full" />
            ) : (
              <Select
                label={t('manual.type')}
                value={form.typeId}
                onChange={(e) => {
                  set('typeId')(e);
                  setAnswers({});
                  setAnswerErrs({});
                }}
                required
                error={errors.typeId}
                placeholder={t('manual.typePlaceholder')}
                options={types.map((x) => ({ value: String(x.id), label: typeName(x) }))}
              />
            )}
            {!ownEntityOnly && entities.length > 0 && (
              <Select
                label={t('manual.entity')}
                value={form.entityCode}
                onChange={set('entityCode')}
                placeholder={t('manual.entityNone')}
                options={entities.map((e) => ({ value: e.code, label: localized(e.name) || e.code }))}
                helperText={t('manual.entityHint')}
              />
            )}
          </Card.Content>
        </Card>

        {/* Who reported it */}
        <Card>
          <Card.Header>
            <Card.Title>{t('manual.reporter')}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-4">
            <ModeChoice value={form.mode} onChange={set('mode')} anonymousAllowed={anonymousAllowed} t={t} />
            {form.mode === 'named' && (
              <div className="space-y-3">
                <Input label={t('manual.name')} value={form.name} onChange={set('name')} required error={errors.name} dir="auto" />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input label={t('manual.email')} type="email" value={form.email} onChange={set('email')} error={errors.email} dir="ltr" />
                  <Input label={t('manual.phone')} type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} dir="ltr" />
                </div>
                <p className="text-xs text-ink-muted">{t('manual.namedHint')}</p>
              </div>
            )}
            <Checkbox checked={form.followUp} onChange={set('followUp')} label={t('manual.followUp')} hint={t('manual.followUpHint')} />
            <Checkbox checked={form.aiOptOut} onChange={set('aiOptOut')} label={t('manual.aiOptOut')} hint={t('manual.aiOptOutHint')} />
          </Card.Content>
        </Card>

        {/* The report itself */}
        <Card>
          <Card.Header>
            <Card.Title>{t('manual.report')}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-5">
            <Input
              label={t('manual.reportTitle')}
              value={form.title}
              onChange={set('title')}
              helperText={type ? t('manual.reportTitleHint', { name: typeName(type) }) : undefined}
              dir="auto"
            />
            <Textarea label={t('manual.description')} value={form.description} onChange={set('description')} rows={3} dir="auto" />
            {!type ? (
              <p className="text-sm text-ink-muted">{t('manual.pickTypeFirst')}</p>
            ) : (
              visibleSections.map((section) => {
                const questions = (section.questions || []).filter((q) => questionKind(q) !== 'file' && isShown(q, answers));
                if (!questions.length) return null;
                return (
                  <section key={section.id || section.section_key} className="space-y-4 border-t border-line-subtle pt-4">
                    {section.title && (
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted" dir="auto" lang={contentLang(section.title)}>
                        {section.title}
                      </h2>
                    )}
                    {questions.map((q) => (
                      <QuestionField
                        key={q.id || q.name}
                        question={electionFor(q, form.mode)}
                        value={answers[q.name]}
                        onChange={(value) => {
                          setAnswers((a) => ({ ...a, [q.name]: value }));
                          setAnswerErrs((e) => ({ ...e, [q.name]: undefined }));
                        }}
                        error={answerErrs[q.name]}
                        defaultCurrency={defaultCurrencyFor(q, organization, entityCurrency)}
                        disabled={saving}
                      />
                    ))}
                  </section>
                );
              })
            )}
          </Card.Content>
        </Card>

        {/* Scans and recordings */}
        <Card>
          <Card.Header>
            <Card.Title>{t('manual.files')}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-3">
            <p className="text-sm text-ink-muted">{hasFileQuestions ? t('manual.filesHintQuestions') : t('manual.filesHint')}</p>
            <FilePicker files={files} onAdd={addFiles} onRemove={(i) => setFiles((f) => f.filter((_, n) => n !== i))} error={errors.files} disabled={saving} t={t} />
          </Card.Content>
        </Card>

        {formError && (
          <Alert variant="error" title={t('manual.notLogged')}>
            {formError}
          </Alert>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="submit" isLoading={saving} startIcon={FileText}>
            {saving && files.length ? t('manual.uploading', { percent: progress }) : t('manual.submit')}
          </Button>
        </div>
      </form>
    </div>
  );
};

const ChannelChoice = ({ value, onChange, error, t }) => {
  const labelId = useId();
  return (
    <div className="space-y-2">
      <span id={labelId} className="block text-sm font-medium text-ink">
        {t('manual.channel')}
        <span className="ms-1 text-danger-fg" aria-hidden="true">*</span>
      </span>
      <div role="radiogroup" aria-labelledby={labelId} aria-required="true" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {MANUAL_CHANNELS.map((channel) => (
          <label
            key={channel}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
              value === channel ? 'border-line-accent bg-accent-soft text-ink' : 'border-line text-ink-secondary hover:bg-subtle'
            }`}
          >
            <input
              type="radio"
              name={labelId}
              checked={value === channel}
              onChange={() => onChange(channel)}
              className="h-4 w-4 border-line-strong text-accent-fg focus:ring-accent-ring"
            />
            {t(`ops.channel.${channel}`)}
          </label>
        ))}
      </div>
      {error && <p className="text-xs text-danger-fg">{error}</p>}
    </div>
  );
};

const ModeChoice = ({ value, onChange, anonymousAllowed, t }) => {
  const labelId = useId();
  const choice = (mode, disabled = false) => (
    <label className={`flex items-start gap-2 text-sm ${disabled ? 'cursor-not-allowed text-ink-muted' : 'cursor-pointer text-ink-secondary'}`}>
      <input
        type="radio"
        name={labelId}
        checked={value === mode}
        onChange={() => onChange(mode)}
        disabled={disabled}
        className="mt-0.5 h-4 w-4 border-line-strong text-accent-fg focus:ring-accent-ring"
      />
      <span>
        <span className="block font-medium text-ink">{t(`manual.mode.${mode}`)}</span>
        <span className="block text-xs text-ink-muted">{t(`manual.mode.${mode}Hint`)}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-2">
      <span id={labelId} className="block text-sm font-medium text-ink">
        {t('manual.mode.label')}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="space-y-2">
        {choice('anonymous', !anonymousAllowed)}
        {choice('named')}
      </div>
      {!anonymousAllowed && <p className="text-xs text-ink-muted">{t('manual.mode.namedOnly')}</p>}
    </div>
  );
};

const Checkbox = ({ checked, onChange, label, hint }) => (
  <label className="flex cursor-pointer items-start gap-2">
    <input type="checkbox" checked={checked} onChange={onChange} className="mt-0.5 h-4 w-4 rounded border-line-strong text-accent-fg focus:ring-accent-ring" />
    <span>
      <span className="block text-sm font-medium text-ink">{label}</span>
      {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
    </span>
  </label>
);

const FilePicker = ({ files, onAdd, onRemove, error, disabled, t }) => {
  const inputId = useId();
  const full = files.length >= ATTACHMENT_MAX_FILES;
  return (
    <div className="space-y-2">
      <label
        htmlFor={inputId}
        className={`flex items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong px-4 py-5 text-sm ${
          full || disabled ? 'cursor-not-allowed text-ink-muted' : 'cursor-pointer text-ink-secondary hover:bg-subtle'
        }`}
      >
        <Paperclip className="h-4 w-4" aria-hidden="true" />
        {full ? t('manual.filesFull', { count: ATTACHMENT_MAX_FILES }) : t('manual.addFiles')}
      </label>
      <input
        id={inputId}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        disabled={full || disabled}
        className="sr-only"
        onChange={(e) => {
          onAdd(e.target.files);
          e.target.value = '';
        }}
      />
      <p className="text-xs text-ink-muted">{attachmentHint()}</p>
      {error && <p className="text-xs text-danger-fg">{error}</p>}
      {files.length > 0 && (
        <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle">
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 truncate text-ink" dir="auto">
                {file.name}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="small"
                onClick={() => onRemove(i)}
                disabled={disabled}
                aria-label={t('manual.removeFile', { name: file.name })}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** After logging: the case number and, once only, the reporter's follow-up code. */
const Logged = ({ result, orgSlug, canOpen, onAnother }) => {
  const { t } = useTranslation('cases');
  const credentials = result.credentials;
  const copy = async () => {
    const ok = await copyToClipboard(t('manual.done.copyText', { number: credentials.report_number, password: credentials.password }));
    if (ok) toast.success(t('manual.done.copied'));
    else toast.error(t('manual.done.copyFailed'));
  };
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-success-fg" aria-hidden="true" />
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-ink">{t('manual.done.title')}</h1>
          <p className="text-sm text-ink-muted">
            {t('manual.done.body', { number: result.report_number, channel: t(`ops.channel.${result.channel}`, { defaultValue: result.channel }) })}
          </p>
          <p className="text-sm text-ink-muted">{result.routed ? t('manual.done.routed') : t('manual.done.notRouted')}</p>
          {result.attachments > 0 && <p className="text-sm text-ink-muted">{t('manual.done.files', { count: result.attachments })}</p>}
        </div>
      </div>

      {credentials && (
        <Card>
          <Card.Header>
            <Card.Title>{t('manual.done.codeTitle')}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-4">
            <Alert variant="warning">
              {t('manual.done.codeOnce')}
            </Alert>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-subtle p-3">
                <dt className="text-xs font-medium text-ink-muted">{t('manual.done.reportNumber')}</dt>
                <dd className="font-mono text-lg font-semibold text-ink" dir="ltr">
                  {credentials.report_number}
                </dd>
              </div>
              <div className="rounded-lg bg-subtle p-3">
                <dt className="text-xs font-medium text-ink-muted">{t('manual.done.password')}</dt>
                <dd className="break-all font-mono text-lg font-semibold text-ink" dir="ltr">
                  {credentials.password}
                </dd>
              </div>
            </dl>
            <p className="text-sm text-ink-muted">{t('manual.done.codeHow')}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" startIcon={Copy} onClick={copy}>
                {t('manual.done.copy')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                startIcon={Download}
                onClick={() => downloadCredentialsFile({ reportNumber: credentials.report_number, password: credentials.password, orgSlug })}
              >
                {t('manual.done.download')}
              </Button>
            </div>
          </Card.Content>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {canOpen && result.id && (
          <Button to={casePath(orgSlug, result.id)} variant="secondary">
            {t('manual.done.open')}
          </Button>
        )}
        <Button type="button" onClick={onAnother}>
          {t('manual.done.another')}
        </Button>
      </div>
    </div>
  );
};

export default LogReport;
