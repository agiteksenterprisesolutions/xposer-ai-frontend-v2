// src/pages/admin/SharedSectionEditor.jsx
//
// One shared section (XPAI-230), edited with the report type builder's
// questions step limited to that one step. Saving writes the draft; nothing
// changes in any report type until the draft is published.
//
// Publishing (admin only) first shows the impact: the types that get a new
// version, those already the same, and retired ones, which are never
// re-versioned. The count shown is sent back, so a list that changed in the
// meantime is refused (409 impact_changed) and shown again.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Eye, History, Lock, Save, Send, Trash2, Unlink } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import Modal, { ConfirmationModal } from '../../components/ui/Modal';
import { reportTypesAPI, sharedSectionsAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import useSEO from '../../hooks/useSEO';
import { staffPath } from '../../utils/navigation';
import { canApproveReportTypes } from '../../utils/permissions';
import { describeError } from '../../utils/errors';
import { formatDate } from '../../utils/formatters';
import { countOf, formToSection, listOf, personName, sectionToForm } from '../../utils/sharedSections';
import useReportTypeDraft from '../../components/reportTypeBuilder/useReportTypeDraft';
import QuestionsStep from '../../components/reportTypeBuilder/QuestionsStep';
import ReporterPreview from '../../components/reportTypeBuilder/ReporterPreview';
import ReportTypeEditorSkeleton from '../../components/reportTypeBuilder/ReportTypeEditorSkeleton';
import { buildCatalog } from '../../components/reportTypeBuilder/catalog';
import { findIssues } from '../../components/reportTypeBuilder/model';

const STATUS_VARIANT = { active: 'success', draft: 'default', inactive: 'warning' };

/** Report types as a short list: name, code, status and the version change. */
const TypeList = ({ types, showVersions = false }) => {
  const { t } = useTranslation('reportTypes');
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {types.map((type) => (
        <li key={type.id || type.code || type.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 truncate font-medium text-ink" dir="auto">
            {type.name}
          </span>
          {type.code && <code className="text-xs text-ink-muted">{type.code}</code>}
          {type.status && (
            <Badge variant={STATUS_VARIANT[type.status] || 'default'} size="small">
              {t(`shared.status.${type.status}`, { defaultValue: type.status })}
            </Badge>
          )}
          {showVersions && type.version != null && (
            <span className="text-xs text-ink-muted">
              {type.new_version != null
                ? t('shared.impact.versionChange', { from: type.version, to: type.new_version })
                : t('shared.versionN', { version: type.version })}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};

const ImpactModal = ({ isOpen, onClose, impact, changedFrom, publishing, error, onPublish }) => {
  const { t } = useTranslation('reportTypes');
  const affected = listOf(impact?.affected);
  const unchanged = listOf(impact?.unchanged);
  const skipped = listOf(impact?.skipped);
  const count = impact?.count ?? affected.length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('shared.impact.title')}
      size="large"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={publishing}>
            {t('common:actions.cancel')}
          </Button>
          <Button startIcon={Send} onClick={onPublish} isLoading={publishing} disabled={!impact}>
            {count > 0 ? t('shared.impact.confirm', { count }) : t('shared.impact.confirmNone')}
          </Button>
        </div>
      }
    >
      {!impact ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {changedFrom != null && (
            <Alert variant="warning">{t('shared.impact.changed', { count, before: changedFrom })}</Alert>
          )}
          <div>
            <p className="text-base font-semibold text-ink">
              {count > 0 ? t('shared.impact.headline', { count }) : t('shared.impact.headlineNone')}
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              {impact.next_version != null
                ? t('shared.impact.explainVersion', { version: impact.next_version })
                : t('shared.impact.explain')}
            </p>
          </div>
          {affected.length > 0 && (
            <section aria-labelledby="impact-affected">
              <h3 id="impact-affected" className="mb-2 text-sm font-semibold text-ink">
                {t('shared.impact.affected', { count: affected.length })}
              </h3>
              <div className="max-h-72 overflow-y-auto scrollbar-thin">
                <TypeList types={affected} showVersions />
              </div>
            </section>
          )}
          {countOf(impact.unchanged) > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-ink-secondary">
                {t('shared.impact.unchanged', { count: countOf(impact.unchanged) })}
              </summary>
              {unchanged.length > 0 && (
                <div className="mt-2 max-h-48 overflow-y-auto scrollbar-thin">
                  <TypeList types={unchanged} />
                </div>
              )}
            </details>
          )}
          {countOf(impact.skipped) > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-ink-secondary">
                {t('shared.impact.skipped', { count: countOf(impact.skipped) })}
              </summary>
              {skipped.length > 0 && (
                <div className="mt-2 max-h-48 overflow-y-auto scrollbar-thin">
                  <TypeList types={skipped} />
                </div>
              )}
            </details>
          )}
          <p className="text-xs text-ink-muted">{t('shared.impact.pinned')}</p>
          {error && <Alert variant="error">{error}</Alert>}
        </div>
      )}
    </Modal>
  );
};

const VersionsModal = ({ isOpen, onClose, sectionKey, versions }) => {
  const { t } = useTranslation('reportTypes');
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState({});

  const toggle = (version) => {
    setOpen((v) => (v === version ? null : version));
    if (detail[version]) return;
    sharedSectionsAPI
      .getVersion(sectionKey, version)
      .then((data) => setDetail((d) => ({ ...d, [version]: data })))
      .catch((err) => setDetail((d) => ({ ...d, [version]: { error: describeError(err).summary } })));
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('shared.versions.title')} size="large">
      {versions.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('shared.versions.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {[...versions]
            .sort((a, b) => b.version - a.version)
            .map((v) => {
              const d = detail[v.version];
              const types = listOf(d?.affected || d?.types || d?.updated);
              return (
                <li key={v.version} className="rounded-lg border border-line">
                  <button
                    type="button"
                    aria-expanded={open === v.version}
                    onClick={() => toggle(v.version)}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-start text-sm hover:bg-hover"
                  >
                    <span className="font-semibold text-ink">{t('shared.versionN', { version: v.version })}</span>
                    <span className="flex-1 text-ink-muted">
                      {v.published_at && formatDate(v.published_at, 'MMM dd, yyyy HH:mm')}
                      {personName(v.published_by) && ` · ${personName(v.published_by)}`}
                    </span>
                    <span className="text-ink-secondary">{t('shared.versions.updated', { count: countOf(v.affected) })}</span>
                  </button>
                  {open === v.version && (
                    <div className="border-t border-line px-3 py-3">
                      {!d ? (
                        <Skeleton className="h-10 w-full" />
                      ) : d.error ? (
                        <Alert variant="error">{d.error}</Alert>
                      ) : types.length ? (
                        <TypeList types={types} />
                      ) : (
                        <p className="text-sm text-ink-muted">{t('shared.versions.noTypes')}</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </Modal>
  );
};

/** The builder for the section, seeded once per load (use a fresh `key`). */
const SectionBuilder = ({ sectionKey, data, canApprove, onReload, onExit }) => {
  const { t } = useTranslation('reportTypes');
  const content = data.draft || data.section;
  const initial = useMemo(() => sectionToForm(sectionKey, content), [sectionKey, content]);
  const draft = useReportTypeDraft(initial, { single: true });
  const { form, dirty, catalog, setCatalog } = draft;

  const [saving, setSaving] = useState(false);
  const [triedSave, setTriedSave] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [unshareOpen, setUnshareOpen] = useState(false);
  const [unsharing, setUnsharing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  // Publishing: { impact, changedFrom, error } while the dialog is open.
  const [publish, setPublish] = useState(null);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    let live = true;
    reportTypesAPI
      .fieldCatalog()
      .then((raw) => live && setCatalog(buildCatalog(raw)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [setCatalog]);

  // Only what is about the step and its questions; the type-level checks
  // (name, owners, core question) belong to report types.
  const issues = useMemo(
    () =>
      findIssues(form, catalog).filter(
        (issue) => (issue.target?.sectionId || issue.target?.questionId) && (triedSave || !issue.blank),
      ),
    [form, catalog, triedSave],
  );
  const blocking = issues.filter((issue) => issue.level === 'error');

  const versions = data.versions || [];
  const published = versions.reduce((max, v) => Math.max(max, v.version || 0), 0) || data.version || null;
  const latest = versions.find((v) => v.version === published);
  const hasDraft = Boolean(data.draft);

  const save = async () => {
    setTriedSave(true);
    setSaveError(null);
    const errors = findIssues(form, catalog).filter(
      (issue) => issue.level === 'error' && (issue.target?.sectionId || issue.target?.questionId),
    );
    if (errors.length) {
      setSaveError({ summary: t('shared.editor.fixFirst', { count: errors.length }), problems: [] });
      return;
    }
    setSaving(true);
    try {
      await sharedSectionsAPI.saveDraft(sectionKey, formToSection(form));
      toast.success(t('shared.editor.saved'));
      onReload();
    } catch (err) {
      setSaveError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  const discard = async () => {
    setDiscarding(true);
    try {
      await sharedSectionsAPI.discardDraft(sectionKey);
      toast.success(t('shared.editor.discarded'));
      setDiscardOpen(false);
      onReload();
    } catch (err) {
      toast.error(describeError(err).summary);
    } finally {
      setDiscarding(false);
    }
  };

  const unshare = async () => {
    setUnsharing(true);
    try {
      await sharedSectionsAPI.unshare(sectionKey);
      toast.success(t('shared.editor.unshared', { key: sectionKey }));
      onExit(true);
    } catch (err) {
      toast.error(describeError(err).summary);
      setUnsharing(false);
    }
  };

  const openPublish = async () => {
    setPublish({ impact: null, changedFrom: null, error: '' });
    try {
      const impact = await sharedSectionsAPI.impact(sectionKey);
      setPublish({ impact, changedFrom: null, error: '' });
    } catch (err) {
      setPublish(null);
      toast.error(describeError(err).summary);
    }
  };

  const confirmPublish = async () => {
    const impact = publish?.impact;
    if (!impact) return;
    const expected = impact.count ?? listOf(impact.affected).length;
    setPublishing(true);
    try {
      const result = await sharedSectionsAPI.publish(sectionKey, expected);
      toast.success(
        t('shared.editor.published', { version: result?.version ?? impact.next_version ?? '', count: countOf(result?.affected ?? expected) }),
      );
      setPublish(null);
      onReload();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      if (err?.response?.status === 409 && detail?.code === 'impact_changed' && detail.impact) {
        // Someone changed a type in the meantime: show the new list, ask again.
        setPublish({ impact: detail.impact, changedFrom: expected, error: '' });
      } else {
        setPublish((p) => ({ ...p, error: describeError(err).summary }));
      }
    } finally {
      setPublishing(false);
    }
  };

  const exit = () => {
    if (dirty && !window.confirm(t('shared.editor.leaveUnsaved'))) return;
    onExit(false);
  };

  const title = form.sections[0]?.title || sectionKey;

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-canvas lg:h-[calc(100dvh-4rem)]">
      <header className="sticky top-16 z-30 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line bg-surface px-4 py-3 sm:px-6 lg:static">
        <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
          <button
            type="button"
            onClick={exit}
            aria-label={t('shared.editor.back')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink-secondary hover:bg-hover"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="flex min-w-0 items-center gap-2 text-base font-semibold text-ink">
              <span className="truncate" dir="auto">
                {title}
              </span>
              <code className="shrink-0 rounded bg-active px-1.5 py-0.5 text-xs font-normal text-ink-secondary">{sectionKey}</code>
            </h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted" aria-live="polite">
              {published ? (
                <span>
                  {t('shared.versionN', { version: published })}
                  {latest?.published_at && ` · ${formatDate(latest.published_at)}`}
                  {personName(latest?.published_by) && ` · ${personName(latest.published_by)}`}
                </span>
              ) : null}
              {published ? <span aria-hidden="true">·</span> : null}
              {dirty ? (
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-warning-solid" aria-hidden="true" />
                  {t('shared.editor.unsaved')}
                </span>
              ) : hasDraft ? (
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-info-solid" aria-hidden="true" />
                  {t('shared.editor.draftSaved')}
                </span>
              ) : (
                <span>{t('shared.editor.noChanges')}</span>
              )}
            </p>
          </div>
        </div>
        <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="small" startIcon={Eye} onClick={() => setPreviewOpen(true)}>
            {t('shared.editor.preview')}
          </Button>
          <Button variant="ghost" size="small" startIcon={History} onClick={() => setVersionsOpen(true)}>
            {t('shared.editor.versions')}
          </Button>
          {canApprove && (
            <Button variant="ghost" size="small" startIcon={Unlink} onClick={() => setUnshareOpen(true)}>
              {t('shared.editor.unshare')}
            </Button>
          )}
          {hasDraft && (
            <Button variant="outline" size="small" startIcon={Trash2} onClick={() => setDiscardOpen(true)}>
              {t('shared.editor.discard')}
            </Button>
          )}
          <Button variant={canApprove ? 'outline' : 'primary'} size="small" startIcon={Save} onClick={save} isLoading={saving} disabled={!dirty}>
            {t('shared.editor.save')}
          </Button>
          {canApprove && (
            <Button
              size="small"
              startIcon={Send}
              onClick={openPublish}
              disabled={dirty || !hasDraft}
              title={dirty ? t('shared.editor.saveBeforePublish') : !hasDraft ? t('shared.editor.nothingToPublish') : undefined}
            >
              {t('shared.editor.publish')}
            </Button>
          )}
        </div>
      </header>

      <p className="flex items-start gap-2 border-b border-line bg-info-soft px-4 py-2 text-xs text-info-fg sm:px-6" role="note">
        <Lock className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{canApprove ? t('shared.editor.noteAdmin') : t('shared.editor.noteOthers')}</span>
      </p>

      {saveError && (
        <div className="border-b border-line px-4 py-3 sm:px-6">
          <Alert variant="error">
            <p>{saveError.summary}</p>
            {saveError.problems?.length > 0 && (
              <ul className="mt-1 list-disc ps-5">
                {saveError.problems.map((p, i) => (
                  <li key={i}>{p.message}</li>
                ))}
              </ul>
            )}
          </Alert>
        </div>
      )}
      {blocking.length > 0 && triedSave && !saveError && (
        <p className="flex items-start gap-2 border-b border-line bg-danger-soft px-4 py-2 text-xs text-danger-fg sm:px-6" role="status">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('shared.editor.fixFirst', { count: blocking.length })}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <QuestionsStep draft={draft} issues={issues} />
      </div>


      <Modal isOpen={previewOpen} onClose={() => setPreviewOpen(false)} title={t('shared.editor.previewTitle')} size="xl">
        <div className="flex justify-center">
          <ReporterPreview form={form} device="desktop" />
        </div>
      </Modal>

      <VersionsModal isOpen={versionsOpen} onClose={() => setVersionsOpen(false)} sectionKey={sectionKey} versions={versions} />

      <ImpactModal
        isOpen={Boolean(publish)}
        onClose={() => !publishing && setPublish(null)}
        impact={publish?.impact}
        changedFrom={publish?.changedFrom}
        error={publish?.error}
        publishing={publishing}
        onPublish={confirmPublish}
      />

      <ConfirmationModal
        isOpen={discardOpen}
        onClose={() => setDiscardOpen(false)}
        onConfirm={discard}
        isLoading={discarding}
        destructive
        title={t('shared.editor.discardTitle')}
        message={t('shared.editor.discardMessage')}
        confirmText={t('shared.editor.discard')}
      />

      <ConfirmationModal
        isOpen={unshareOpen}
        onClose={() => setUnshareOpen(false)}
        onConfirm={unshare}
        isLoading={unsharing}
        destructive
        title={t('shared.editor.unshareTitle', { key: sectionKey })}
        message={t('shared.editor.unshareMessage')}
        confirmText={t('shared.editor.unshare')}
      />
    </div>
  );
};

const SharedSectionEditor = () => {
  const { key } = useParams();
  const { t } = useTranslation('reportTypes');
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const canApprove = canApproveReportTypes(user);
  const listPath = staffPath(user?.organization_slug, 'report-types/shared-sections');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [seed, setSeed] = useState(0);

  useSEO({ title: t('shared.editor.seoTitle', { key }), noIndex: true });

  const load = useCallback(() => {
    sharedSectionsAPI
      .get(key)
      .then((next) => {
        setData(next);
        setError(null);
        setSeed((s) => s + 1);
      })
      .catch((err) => setError(describeError(err)));
  }, [key]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  if (error && !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Alert variant="error">{error.status === 404 ? t('shared.editor.notShared', { key }) : error.summary}</Alert>
        <Button variant="secondary" to={listPath} startIcon={ArrowLeft} className="mt-4">
          {t('shared.editor.back')}
        </Button>
      </div>
    );
  }
  if (!data) return <ReportTypeEditorSkeleton />;

  return (
    <SectionBuilder
      key={seed}
      sectionKey={key}
      data={data}
      canApprove={canApprove}
      onReload={load}
      onExit={() => navigate(listPath)}
    />
  );
};

export default SharedSectionEditor;
