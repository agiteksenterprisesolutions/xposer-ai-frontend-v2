// src/components/reportTypeBuilder/ReportTypeEditor.jsx
//
// Creating or editing a report type, in three steps: Questions, Handling and
// Review. Each step fits one screen, so the work never reads as one long form.
// Nothing reaches the server until the user saves; leaving with unsaved
// changes asks first.
//
// The field catalogue (the standard questions) is fetched when the builder
// opens. A live type must ask the core question: with a compliance code set,
// Publish and Active stay off until it's there, and the server's 400
// missing_core_field is a backstop, shown verbatim on Review with a way to
// add what it names.
//
// Only the questions are versioned: changing them saves a new version, and
// reports already started keep the one they began with. The header shows the
// current version, which opens the history.
//
// Approval (XPAI-104): making a type active is the approval, and only the
// admin may (`canApprove`). Others save drafts, which wait for the admin. On a
// live type, `liveLocked` (not the admin) leaves only the name and
// description editable: the questions show read-only, the settings are
// disabled, and the page sends only those two fields.
//
// Shared sections (XPAI-230): the organization's shared section keys are
// fetched too, and a step with one of them shows read-only, linking to where
// it is edited once for every type.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock, Eye, History, Info, Lock, Send } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import Modal, { ConfirmationModal } from '../layout/Modal';
import { useUIStore } from '../../store/uiStore';
import useReportTypeDraft from './useReportTypeDraft';
import QuestionsStep from './QuestionsStep';
import HandlingStep from './HandlingStep';
import ReviewStep from './ReviewStep';
import ReporterPreview from './ReporterPreview';
import { findIssues, saveErrorFields } from './model';
import { buildCatalog } from './catalog';
import { reportTypesAPI, sharedSectionsAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import { staffPath } from '../../utils/navigation';
import { reportTypeStatus, toReportTypePayload } from '../../utils/reportTypes';
import VersionHistory, { VersionForm } from './VersionHistory';
import { describeError } from '../../utils/errors';

// Labels: builder:steps.<id>.
const STEPS = [{ id: 'questions' }, { id: 'handling' }, { id: 'review' }];

// Labels: builder:editor.pill.<status>.
const STATUS_PILL = {
  new: 'bg-active text-ink-secondary',
  draft: 'bg-active text-ink-secondary',
  active: 'bg-success-soft text-success-fg',
  inactive: 'bg-warning-soft text-warning-fg',
};

/**
 * Use a fresh `key` per report type: the draft is seeded once.
 *
 * `onSave(form)` resolves when saved and throws the server's error when
 * refused; a refusal about one field (an owner role, the compliance code, the
 * retention period) is shown under that field. `problems` is the server's
 * governance_problems for the saved type. `typeId` and `version` (the
 * current form version) are for an existing type.
 */
const ReportTypeEditor = ({
  initialData,
  isNew,
  codeLocked = false,
  saving = false,
  problems = [],
  onSave,
  onExit,
  initialStep,
  onStepChange,
  typeId = null,
  canApprove = true,
  liveLocked = false,
  version = null,
  notice = null,
}) => {
  const draft = useReportTypeDraft(initialData);
  const { t, i18n } = useTranslation('builder');
  const language = i18n.resolvedLanguage;
  const { form, dirty, select } = draft;
  const [step, setStep] = useState(initialStep || 'questions');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [triedSave, setTriedSave] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [historyOpen, setHistoryOpen] = useState(false);

  // The questions as a save would send them, to tell whether this save makes a
  // new version. Ids are kept, as on a real save, so moving nothing reads as
  // unchanged.
  const questionsOf = (sections) => JSON.stringify(toReportTypePayload({ sections }, { keepIds: true }).sections);
  const [savedQuestions] = useState(() => questionsOf(initialData?.sections || []));
  const questionsChanged = useMemo(
    () => !isNew && dirty && questionsOf(form.sections || []) !== savedQuestions,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isNew, dirty, form.sections, savedQuestions],
  );

  const { catalog, setCatalog } = draft;
  // A refused activation: { message, fields } from 400 missing_core_field.
  const [coreError, setCoreError] = useState(null);

  useEffect(() => {
    let live = true;
    reportTypesAPI
      .fieldCatalog()
      .then((raw) => live && setCatalog(buildCatalog(raw)))
      // Without it the builder still works, as it did before the catalogue.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [setCatalog]);

  const { setSharedKeys } = draft;
  useEffect(() => {
    let live = true;
    sharedSectionsAPI
      .list({ quiet: true })
      .then((data) => live && setSharedKeys((data?.items || []).map((item) => item.section_key)))
      // Without it nothing shows as shared; the server still refuses a change.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [setSharedKeys]);
  const orgSlug = useAuthStore((state) => state.user?.organization_slug);
  const sharedPath = useCallback(
    (key) => staffPath(orgSlug, `report-types/shared-sections/${encodeURIComponent(key)}`),
    [orgSlug],
  );

  // `language`: the messages are worded in the interface language when found.
  const issues = useMemo(
    () => findIssues(form, catalog),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, catalog, language],
  );
  // What going live would need: the core questions it doesn't ask yet.
  const activationBlock = useMemo(
    () => findIssues({ ...form, status: 'active' }, catalog).filter((i) => i.check === 'core' && i.level === 'error'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, catalog, language],
  );
  const errors = issues.filter((issue) => issue.level === 'error');
  // Until a save is tried, only flag what's actually been touched, not the
  // empty step a brand-new type starts with.
  const visibleIssues = triedSave ? issues : issues.filter((i) => !i.blank);
  const questionErrors = errors.filter((i) => i.target?.sectionId || i.check === 'steps').length;

  // The builder takes the whole content area rather than a padded column.
  useEffect(() => {
    useUIStore.setState({ fullBleed: true });
    return () => useUIStore.setState({ fullBleed: false });
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const goTo = (next) => {
    setStep(next);
    onStepChange?.(next);
    document.getElementById('rtb-scroll')?.scrollTo({ top: 0 });
  };

  /** Jump to where an issue can be fixed. */
  const fix = (target) => {
    if (target?.standard) {
      draft.turnOnStandard(target.standard);
      setCoreError(null);
      goTo('questions');
    } else if (target?.questionId || target?.sectionId) {
      select({ sectionId: target.sectionId, questionId: target.questionId ?? null });
      goTo('questions');
    } else if (target?.step === 'questions') goTo('questions');
    else goTo('handling');
  };

  const save = async (status) => {
    setTriedSave(true);
    const blocking = status ? findIssues({ ...form, status }, catalog).filter((i) => i.level === 'error') : errors;
    if (blocking.length) {
      goTo('review');
      toast.error(t('editor.fixBeforeSaving', { count: blocking.length }));
      return;
    }
    try {
      await onSave({ ...form, ...(status ? { status } : {}) });
      draft.setDirty(false);
      setServerErrors({});
      setCoreError(null);
    } catch (err) {
      const detail = (err?.response ? err.response.data : err)?.detail;
      if (detail?.code === 'missing_core_field') {
        setCoreError({ message: detail.message, fields: Array.isArray(detail.fields) ? detail.fields : [] });
        goTo('review');
        toast.error(t('editor.notSavedReview'));
        return;
      }
      const described = describeError(err);
      const fields = saveErrorFields(described, form);
      if (Object.keys(fields).length) {
        setServerErrors(fields);
        goTo('handling');
        toast.error(t('editor.notSavedField'));
      } else {
        toast.error(described.summary);
      }
    }
  };

  const exit = () => (dirty ? setConfirmLeave(true) : onExit());

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const pillStatus = isNew ? 'new' : STATUS_PILL[reportTypeStatus(form)] ? reportTypeStatus(form) : 'draft';
  const pillClass = STATUS_PILL[pillStatus];
  const pillLabel = t(`editor.pill.${pillStatus}`);

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-canvas lg:h-[calc(100dvh-4rem)]">
      <header className="sticky top-16 z-30 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line bg-surface px-4 py-3 sm:px-6 lg:static">
        <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-3">
          <button
            type="button"
            onClick={exit}
            aria-label={t('editor.backToTypes')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink-secondary hover:bg-hover"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <input
                aria-label={t('editor.nameLabel')}
                value={form.name}
                onChange={(e) => draft.setField('name', e.target.value)}
                placeholder={t('editor.untitledType')}
                className="-ms-1 min-w-[12ch] max-w-full truncate rounded-md border border-transparent bg-transparent px-1 text-base font-semibold text-ink outline-none [field-sizing:content] placeholder:text-ink-muted hover:border-line focus:border-line-accent"
              />
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${pillClass}`}>{pillLabel}</span>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted" aria-live="polite">
              {dirty ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-warning-solid" aria-hidden="true" />
                  {t('editor.unsaved')}
                </>
              ) : isNew ? (
                t('editor.notSavedYet')
              ) : (
                <>
                  <Check className="h-3.5 w-3.5 text-success-fg" aria-hidden="true" />
                  {t('editor.allSaved')}
                </>
              )}
              {!isNew && version != null && typeId && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(true)}
                    className="inline-flex items-center gap-1 font-medium text-link hover:underline"
                    title={t('editor.versionTitle')}
                  >
                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('versions.version', { version })}
                  </button>
                </>
              )}
            </p>
          </div>
        </div>

        <nav aria-label={t('editor.stepsLabel')} className="order-last flex w-full gap-1 rounded-xl bg-active p-1 sm:order-none sm:w-auto" data-tour="rtb-steps">
          {STEPS.map((s, i) => {
            const current = s.id === step;
            const flagged = s.id === 'questions' && triedSave && questionErrors > 0;
            return (
              <button
                key={s.id}
                type="button"
                aria-current={current ? 'step' : undefined}
                onClick={() => goTo(s.id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 text-sm transition-colors sm:flex-none ${
                  current ? 'bg-surface font-semibold text-ink shadow-sm' : 'font-medium text-ink-muted hover:text-ink'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                    flagged
                      ? 'bg-danger-solid text-white'
                      : current
                        ? 'bg-accent text-on-accent'
                        : i < stepIndex
                          ? 'bg-success-solid text-white'
                          : 'border-[1.5px] border-line-strong'
                  }`}
                >
                  {flagged ? questionErrors : i < stepIndex && !current ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                {t(`steps.${s.id}`)}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-[1_1_16rem] items-center justify-end gap-2">
          {step === 'questions' && (
            <Button
              variant="secondary"
              startIcon={Eye}
              onClick={() => setPreviewOpen(true)}
              aria-label={t('editor.preview')}
              data-tour="rtb-preview"
            >
              <span className="hidden sm:inline">{t('editor.preview')}</span>
            </Button>
          )}
          {step !== 'questions' && isNew && (
            <Button variant="secondary" onClick={() => goTo(STEPS[stepIndex - 1].id)}>
              {t('common:actions.back')}
            </Button>
          )}
          {!isNew && (
            <Button variant={step === 'review' ? 'primary' : 'secondary'} onClick={() => save()} isLoading={saving} startIcon={Check}>
              {t('editor.saveChanges')}
            </Button>
          )}
          {!isNew && canApprove && reportTypeStatus(form) === 'draft' && (
            <Button
              onClick={() => save('active')}
              isLoading={saving}
              disabled={activationBlock.length > 0}
              title={activationBlock[0]?.message}
              startIcon={Send}
            >
              {t('editor.approvePublish')}
            </Button>
          )}
          {isNew && step === 'review' && (
            <>
              <Button variant={canApprove ? 'secondary' : 'primary'} onClick={() => save('draft')} disabled={saving}>
                {t('editor.saveDraft')}
              </Button>
              {canApprove && <Button
                onClick={() => save('active')}
                isLoading={saving}
                disabled={activationBlock.length > 0}
                title={activationBlock[0]?.message}
                startIcon={Send}
                data-tour="rtb-submit"
              >
                {t('editor.publish')}
              </Button>}
            </>
          )}
          {step !== 'review' && (
            <Button
              variant={isNew ? 'primary' : 'ghost'}
              endIcon={ArrowRight}
              onClick={() => goTo(STEPS[stepIndex + 1].id)}
              data-tour="rtb-next"
            >
              {isNew ? t('editor.nextStep', { step: t(`steps.${STEPS[stepIndex + 1].id}`) }) : t(`steps.${STEPS[stepIndex + 1].id}`)}
            </Button>
          )}
        </div>
      </header>

      {notice && <div className="border-b border-line px-4 py-3 sm:px-6">{notice}</div>}

      {liveLocked && (
        <p className="flex items-start gap-2 border-b border-line bg-warning-soft px-4 py-2 text-xs text-warning-fg sm:px-6" role="status">
          <Lock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('editor.liveLocked')}</span>
        </p>
      )}
      {!liveLocked && !canApprove && (isNew || reportTypeStatus(form) === 'draft') && (
        <p className="flex items-start gap-2 border-b border-line bg-info-soft px-4 py-2 text-xs text-info-fg sm:px-6" role="status">
          <Clock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isNew ? t('editor.adminPublishes') : t('editor.awaitingApproval')}</span>
        </p>
      )}
      {questionsChanged && !liveLocked && (
        <p className="flex items-start gap-2 border-b border-line bg-info-soft px-4 py-2 text-xs text-info-fg sm:px-6" role="status">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {version != null ? t('editor.newVersionNumbered', { version: version + 1 }) : t('editor.newVersion')}
          </span>
        </p>
      )}

      <div id="rtb-scroll" className={`flex min-h-0 flex-1 flex-col ${step === 'questions' ? '' : 'lg:overflow-y-auto lg:scrollbar-thin'}`}>
        {step === 'questions' && !liveLocked && (
          <QuestionsStep draft={draft} issues={visibleIssues} sharedPath={sharedPath} />
        )}
        {step === 'questions' && liveLocked && (
          // The live form, read-only: only the admin may change it.
          <div className="mx-auto w-full max-w-3xl px-4 py-7 sm:px-6">
            {typeId && version != null ? (
              <VersionForm typeId={typeId} version={version} />
            ) : (
              <p className="text-sm text-ink-muted">{t('editor.liveLocked')}</p>
            )}
          </div>
        )}
        {step === 'handling' && (
          <HandlingStep
            draft={draft}
            codeLocked={codeLocked}
            settingsLocked={liveLocked}
            nameError={triedSave && !form.name?.trim() ? t('editor.nameRequired') : null}
            problems={problems}
            serverErrors={serverErrors}
            onClearError={(field) => setServerErrors(({ [field]: _cleared, ...rest }) => rest)}
          />
        )}
        {step === 'review' && (
          <ReviewStep
            draft={draft}
            issues={issues}
            isNew={isNew}
            onFix={fix}
            problems={problems}
            activationBlock={activationBlock}
            coreError={coreError}
            canApprove={canApprove}
          />
        )}
      </div>

      <Modal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={t('editor.previewTitle')}
        size="xl"
        footer={
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-ink-muted">{t('editor.previewHint')}</span>
            <span className="flex rounded-lg bg-active p-0.5">
              {['desktop', 'phone'].map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={previewDevice === d}
                  onClick={() => setPreviewDevice(d)}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium ${previewDevice === d ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}
                >
                  {t(`review.device.${d}`)}
                </button>
              ))}
            </span>
          </div>
        }
      >
        <div className="flex justify-center">
          <ReporterPreview key={previewDevice} form={form} device={previewDevice} />
        </div>
      </Modal>

      {typeId && (
        <VersionHistory
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          typeId={typeId}
          currentVersion={version}
        />
      )}

      <ConfirmationModal
        isOpen={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          onExit();
        }}
        title={t('editor.leaveTitle')}
        message={isNew ? t('editor.leaveNew') : t('editor.leaveEdit')}
        confirmText={t('editor.leave')}
        cancelText={t('editor.keepEditing')}
      />
    </div>
  );
};

export default ReportTypeEditor;
