// src/pages/admin/KnowledgeBase.jsx
//
// Organization policy documents the AI agents may quote. Uploading is
// asynchronous — the API answers 202 with everything "pending" and parsing
// plus embedding a PDF takes 20–40s — so the table polls until nothing is
// unsettled.
//
// Documents and each agent's instructions on the AI Agents page are
// independent and additive: either, both, or neither is a supported setup.
import { Trans, useTranslation } from 'react-i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  UploadCloud,
  Trash2,
  Loader2,
  FileText,
  RefreshCw,
  X,
  AlertTriangle,
  ArrowRight,
  Terminal,
  Download,
} from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../../components/ui/Card';
import Table, { TableLoading } from '../../components/ui/Table';
import Skeleton from '../../components/ui/Skeleton';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import { ConfirmationModal } from '../../components/ui/Modal';
import AgentAssignmentPicker, { DEFAULT_SENTINEL } from '../../components/agents/AgentAssignmentPicker';
import DocumentRolesEditor from '../../components/agents/DocumentRolesEditor';
import ReconcileModal from '../../components/agents/ReconcileModal';
import { staffPath } from '../../utils/navigation';
import { errorSummary } from '../../utils/errors';
import { agentKbAPI } from '../../api';
import { saveBlob } from '../../utils/download';
import { useAuthStore } from '../../store/authStore';
import DashboardTour from '../../components/tour/DashboardTour';
import { useIsDesktop } from '../../components/tour/useIsDesktop';
import useSEO from '../../hooks/useSEO';
import { useCan } from '../../hooks/useCan';
import { ACCESS, PERM } from '../../utils/permissions';
import { formatFileSize, parseServerDate } from '../../utils/formatters';
import { intlLocale, isRtl } from '../../utils/locale';
import {
  KB_ACCEPT_ATTR,
  KB_ACCEPTED_EXTENSIONS,
  KB_MAX_DOCUMENTS_PER_ORG,
  KB_MAX_FILES_PER_REQUEST,
  getKbStatus,
  hasUnsettledDocuments,
  validateKbUpload,
  agentErrorMessage,
  isServiceUnavailable,
  agentOrgRequiredMessage,
} from '../../utils/agents';

const KNOWLEDGE_BASE_TOUR_KEY = 'xposer_knowledge_base_tour_seen';

// Fast enough to feel live, slow enough not to hammer the service while a
// batch of PDFs is being embedded.
const POLL_INTERVAL_MS = 4000;

const formatUploadedAt = (dateString) => {
  const date = parseServerDate(dateString);
  if (!date) return '—';
  return date.toLocaleDateString(intlLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

// `needs_reindex`: the index no longer matches how the service indexes
// today (embedding model or chunking changed). Always false while a document
// is still being processed. Re-indexing works from the stored original, so it
// is offered on an out-of-date index and on a failed document.
const StatusCell = ({ document: doc, canManage, reindexing, onReindex }) => {
  const { t } = useTranslation('agents');
  const status = getKbStatus(doc.status);
  const canReindex = canManage && !status.spinner && (doc.needs_reindex || doc.status === 'failed');

  return (
    <div className="space-y-1">
      <Badge variant={status.variant} size="small" dot={!status.spinner}>
        {status.spinner && <Loader2 className="h-3 w-3 animate-spin" />}
        {status.label}
      </Badge>
      {doc.status === 'failed' && doc.error && (
        // Shown verbatim: the backend's message is the only thing that tells
        // the admin whether to re-upload as .txt or fix the file itself.
        <p className="max-w-xs text-[11px] leading-snug text-danger-fg" dir="auto">{doc.error}</p>
      )}
      {doc.needs_reindex && !status.spinner && (
        <div className="space-y-1">
          <Badge variant="warning" size="small" title={doc.reindex_reason || undefined}>
            {t('kb.indexStale')}
          </Badge>
          {doc.reindex_reason && (
            <p className="max-w-xs text-[11px] leading-snug text-ink-muted" dir="auto">{doc.reindex_reason}</p>
          )}
        </div>
      )}
      {canReindex && (
        <Button
          variant="outline"
          size="small"
          startIcon={RefreshCw}
          isLoading={reindexing}
          onClick={() => onReindex(doc)}
          aria-label={t('kb.reindexNamed', { name: doc.filename })}
        >
          {t('kb.reindex')}
        </Button>
      )}
    </div>
  );
};

const KnowledgeBase = () => {
  const { t, i18n } = useTranslation('agents');
  useSEO({
    title: t('kb.title'),
    description: t('kb.seoDescription'),
    noIndex: true,
  });

  const { user } = useAuthStore();
  // agent:read opens this page; uploading, reassigning and deleting documents
  // need agent:manage.
  const can = useCan();
  const canManage = can(PERM.agentManage);
  // agent:kb_read alone (XPAI-19): the documents in a trimmed shape (no agents,
  // chunks or staleness), and no agent calls, which would be refused.
  const agentView = can(PERM.agentRead);
  // Only link to AI Agents for people who can open it (XPAI-19).
  const canOpenAgents = can(ACCESS.agents);
  const isDesktop = useIsDesktop();
  const tourRef = useRef(null);
  const fileInputRef = useRef(null);
  const pollRef = useRef(null);

  // The agents documents can be assigned to — only active agents that can
  // actually consult the knowledge base — and the "every agent" sentinel.
  const [agents, setAgents] = useState([]);
  const [agentsLoaded, setAgentsLoaded] = useState(false);
  const [sentinel, setSentinel] = useState(DEFAULT_SENTINEL);
  const [reconciling, setReconciling] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [serviceError, setServiceError] = useState(null);

  const [pendingFiles, setPendingFiles] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([DEFAULT_SENTINEL]);
  const [validationErrors, setValidationErrors] = useState([]);
  const [isDragging, setIsDragging] = useState(false);

  const [documentToDelete, setDocumentToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Super admins have no organization, and every one of these endpoints is
  // org-scoped — the resulting 400 reads like a bug unless it is explained.
  const missingOrganization = !user?.organization_id;

  const fetchDocuments = useCallback(async ({ silent = false } = {}) => {
    if (missingOrganization) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await agentKbAPI.listDocuments();
      setDocuments(Array.isArray(data) ? data : []);
      setServiceError(null);
    } catch (error) {
      console.error('Error fetching knowledge base documents:', error);
      // The interceptor already toasts; the panel explains what it means.
      if (isServiceUnavailable(error)) {
        setServiceError(agentErrorMessage(error, t('activity.serviceDown')));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [missingOrganization, t]);

  // Agents come from the API, not a fixed list: an agent the organization
  // invents appears as soon as it can consult the knowledge base, and drops
  // out when it can't. New uploads default to every such agent.
  const loadAgents = useCallback(async () => {
    if (missingOrganization || !agentView) return;
    try {
      const data = await agentKbAPI.listRoles();
      const list = Array.isArray(data?.agents)
        ? data.agents
        : (data?.roles || []).map((code) => ({ code, name: code }));
      setAgents(list);
      setSentinel(data?.all_agents_sentinel || DEFAULT_SENTINEL);
      setAgentsLoaded(true);
    } catch (error) {
      console.error('Error fetching knowledge base agents:', error);
      if (isServiceUnavailable(error)) {
        setServiceError(agentErrorMessage(error, t('activity.serviceDown')));
      }
    }
  }, [missingOrganization, agentView, t]);

  useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // Poll only while something is still parsing or indexing, and stop as soon
  // as every document has settled on ready or failed.
  const isPolling = hasUnsettledDocuments(documents);
  useEffect(() => {
    if (!isPolling) return undefined;

    pollRef.current = setInterval(() => {
      fetchDocuments({ silent: true });
    }, POLL_INTERVAL_MS);

    return () => clearInterval(pollRef.current);
  }, [isPolling, fetchDocuments]);

  const addFiles = (incoming) => {
    const files = Array.from(incoming || []);
    if (files.length === 0) return;

    // De-duplicate by name + size so dropping the same file twice doesn't
    // spend one of the ten slots.
    setPendingFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const merged = [...prev];
      files.forEach((file) => {
        const key = `${file.name}:${file.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(file);
        }
      });
      return merged;
    });
    setValidationErrors([]);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (uploading || serviceError) return;
    addFiles(event.dataTransfer?.files);
  };

  const handleFileInput = (event) => {
    addFiles(event.target.files);
    // Reset so picking the same file again still fires onChange.
    event.target.value = '';
  };

  const removePendingFile = (index) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
    setValidationErrors([]);
  };

  const handleUpload = async () => {
    // The server validates the whole batch before storing anything, so a
    // rejection means none of the files were saved. Checking here first keeps
    // that round trip out of the way for the obvious cases.
    const errors = validateKbUpload(pendingFiles, documents.length);
    if (errors.length > 0) {
      setValidationErrors(errors);
      return;
    }

    setUploading(true);
    setValidationErrors([]);
    try {
      const result = await agentKbAPI.uploadDocuments(pendingFiles, selectedRoles);
      toast.success(result?.message || t('kb.accepted', { count: pendingFiles.length }));
      setPendingFiles([]);
      // 202 means "queued", not "indexed" — refresh so the new rows appear and
      // the poller picks them up.
      await fetchDocuments({ silent: true });
    } catch (error) {
      console.error('Error uploading knowledge base documents:', error);
      setValidationErrors([errorSummary(error) || t('kb.uploadFailed')]);
      // The usual 400 is "no agent can consult the knowledge base" — refresh
      // the agent list so the page shows that as its empty state.
      loadAgents();
    } finally {
      setUploading(false);
    }
  };

  const handleRolesChange = async (doc, nextRoles) => {
    const previous = doc.roles;
    // Optimistic: PATCH neither re-parses nor re-embeds, so it is quick, and
    // the checkbox should not feel like it lags.
    setDocuments((prev) =>
      prev.map((d) => (d.id === doc.id ? { ...d, roles: nextRoles } : d))
    );
    try {
      const updated = await agentKbAPI.updateDocumentRoles(doc.id, nextRoles);
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, ...updated } : d)));
      // stale_roles / orphaned are derived server-side; re-read them.
      fetchDocuments({ silent: true });
    } catch (error) {
      console.error('Error updating document roles:', error);
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, roles: previous } : d))
      );
    }
  };

  // ─── Re-index ──────────────────────────────────────────────────────────
  const [reindexingIds, setReindexingIds] = useState(() => new Set());
  const reindexOne = async (doc) => {
    try {
      const updated = await agentKbAPI.reindexDocument(doc.id);
      // Back in `pending`: the poller follows it from here.
      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, ...(updated || {}), status: updated?.status || 'pending' } : d)));
      return true;
    } catch (error) {
      const code = error?.response?.data?.detail?.code ?? error?.response?.data?.code;
      if (error?.response?.status === 409 || code === 'already_indexing') toast.info(t('kb.alreadyIndexing', { name: doc.filename }));
      else if (error?.response?.status === 404) toast.error(t('kb.reindexGone', { name: doc.filename }));
      else toast.error(t('kb.reindexFailed', { name: doc.filename, reason: errorSummary(error) }));
      return false;
    }
  };
  const handleReindex = async (docs) => {
    const list = Array.isArray(docs) ? docs : [docs];
    setReindexingIds((prev) => new Set([...prev, ...list.map((d) => d.id)]));
    let started = 0;
    for (const doc of list) {
      // One at a time: each one is a full parse and embed on the service.
      if (await reindexOne(doc)) started += 1;
    }
    setReindexingIds((prev) => {
      const next = new Set(prev);
      list.forEach((d) => next.delete(d.id));
      return next;
    });
    if (started) toast.success(t('kb.reindexStarted', { count: started }));
    fetchDocuments({ silent: true });
  };

  // ─── Download the original (XPAI-43) ─────────────────────────────────────
  const [downloadingId, setDownloadingId] = useState(null);
  const handleDownload = async (doc) => {
    setDownloadingId(doc.id);
    try {
      const { blob, filename } = await agentKbAPI.downloadDocument(doc.id, doc.filename);
      saveBlob(blob, filename);
    } catch (error) {
      toast.error(t('kb.downloadFailed', { name: doc.filename, reason: errorSummary(error) }));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async () => {
    if (!documentToDelete) return;
    setDeleting(true);
    try {
      await agentKbAPI.deleteDocument(documentToDelete.id);
      setDocuments((prev) => prev.filter((d) => d.id !== documentToDelete.id));
      toast.success(t('kb.deleted'));
      setDocumentToDelete(null);
    } catch (error) {
      console.error('Error deleting document:', error);
    } finally {
      setDeleting(false);
    }
  };

  const readyCount = documents.filter((doc) => doc.status === 'ready').length;
  const remainingSlots = Math.max(KB_MAX_DOCUMENTS_PER_ORG - documents.length, 0);
  const noConsultingAgents = agentsLoaded && agents.length === 0;
  const uploadDisabled = Boolean(serviceError) || missingOrganization || noConsultingAgents;
  const staleCount = documents.filter((doc) => doc.stale_roles?.length > 0).length;
  const orphanedCount = documents.filter((doc) => doc.orphaned).length;
  const outOfDate = documents.filter((doc) => doc.needs_reindex && !getKbStatus(doc.status).spinner);

  const tourSteps = useMemo(() => {
    const steps = [];
    if (isDesktop) {
      steps.push({
        target: '[data-tour="sidebar-knowledge-base"]',
        title: t('kb.tour.sidebarTitle'),
        content: t('kb.tour.sidebar'),
        placement: isRtl() ? 'left' : 'right',
        skipBeacon: true,
      });
    }

    steps.push(
      {
        target: '[data-tour="kb-upload"]',
        title: t('kb.tour.uploadTitle'),
        content: t('kb.tour.upload'),
        placement: 'bottom',
        skipBeacon: !isDesktop,
      },
      {
        target: '[data-tour="kb-table"]',
        title: t('kb.tour.tableTitle'),
        content: t('kb.tour.table'),
        placement: 'top',
      }
    );

    steps.push({
      target: '[data-tour="tour-user-menu"]',
      title: t('kb.tour.accountTitle'),
      content: t('kb.tour.account'),
      placement: 'bottom',
    });

    return steps;
    // i18n.language: rebuild the steps when the language changes.
  }, [isDesktop, t, i18n.language]);

  if (missingOrganization) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('kb.title')}</h1>
          <p className="text-sm text-ink-muted">{t('kb.subtitleShort')}</p>
        </div>
        <Alert variant="warning" title={t('activity.noOrg')}>
          {agentOrgRequiredMessage()}
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <DashboardTour ref={tourRef} storageKey={KNOWLEDGE_BASE_TOUR_KEY} steps={tourSteps} />

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('kb.title')}</h1>
          <p className="text-sm text-ink-muted">{t('kb.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            startIcon={RefreshCw}
            onClick={() => fetchDocuments()}
            isLoading={loading}
          >
            {t('page.refresh')}
          </Button>
        </div>
      </div>

      {serviceError && (
        <Alert variant="warning" title={t('kb.unavailable')}>
          {serviceError} {t('kb.unavailableBody')}
        </Alert>
      )}

      {/* Instructions and documents are additive, and admins routinely assume
          it is one or the other. */}
      <Alert variant="info" title={t('kb.togetherTitle')}>
        <span className="block">
          <Trans
            t={t}
            i18nKey="kb.together"
            components={{
              lnk: canOpenAgents ? <Link to={staffPath(user?.organization_slug, 'agents')} className="text-link hover:underline" /> : <span />,
            }}
          />
        </span>
      </Alert>

      {!canManage && (
        <Alert variant="info" title={t('page.viewOnly')}>
          {t('kb.viewOnlyBody')}
        </Alert>
      )}

      {noConsultingAgents && (
        <Alert variant="warning" title={t('kb.noConsultingTitle')}>
          {t('kb.noConsulting')}{' '}
          <Link to={staffPath(user?.organization_slug, 'agents')} className="inline-flex items-center gap-1 font-medium text-link hover:underline">
            {t('summarizer.openInAgents')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Alert>
      )}

      {/* Upload panel */}
      {canManage && !noConsultingAgents && (
      <Card title={t('kb.uploadTitle')} icon={UploadCloud} data-tour="kb-upload">
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploadDisabled) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => !uploadDisabled && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            aria-label={t('kb.dropLabel')}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !uploadDisabled) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              uploadDisabled
                ? 'cursor-not-allowed border-line-subtle opacity-60'
                : isDragging
                  ? 'cursor-pointer border-line-accent bg-accent-soft'
                  : 'cursor-pointer border-line hover:border-line-strong hover:bg-hover'
            }`}
          >
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-fg">
              <UploadCloud className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-ink">{t('kb.drop')}</p>
            <p className="max-w-md text-xs text-ink-muted">
              {t('kb.limits', { max: KB_MAX_FILES_PER_REQUEST })}{' '}
              <span className={loading ? 'invisible' : undefined}>
                {t('kb.slots', { count: remainingSlots, max: KB_MAX_DOCUMENTS_PER_ORG })}
              </span>
            </p>
            <p className="max-w-lg text-[11px] text-ink-subtle" dir="ltr">
              {KB_ACCEPTED_EXTENSIONS.join('  ')}
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={KB_ACCEPT_ATTR}
            className="hidden"
            onChange={handleFileInput}
          />

          {pendingFiles.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-ink-subtle">
                {t('kb.readyToUpload', { count: pendingFiles.length })}
              </p>
              <ul className="space-y-1.5">
                {pendingFiles.map((file, index) => (
                  <li
                    key={`${file.name}-${file.size}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-line-subtle bg-subtle px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-ink-subtle" />
                      <span className="truncate text-sm text-ink" dir="auto">{file.name}</span>
                      <span className="shrink-0 text-xs text-ink-subtle">
                        {formatFileSize(file.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePendingFile(index)}
                      disabled={uploading}
                      aria-label={t('editor.decisions.remove', { name: file.name })}
                      className="shrink-0 rounded-md p-1 text-ink-subtle transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.04em] text-ink-subtle">
              {t('kb.allowedAgents')}
            </p>
            <AgentAssignmentPicker
              agents={agents}
              sentinel={sentinel}
              value={selectedRoles}
              onChange={setSelectedRoles}
              disabled={uploading || uploadDisabled}
            />
            <p className="mt-2 text-[11px] text-ink-muted">
              {t('kb.allowedHint')}
            </p>
          </div>

          {validationErrors.length > 0 && (
            <Alert variant="error" title={t('kb.nothingUploaded')}>
              <ul className="list-disc space-y-1 ps-4">
                {validationErrors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-ink-subtle">
              {t('kb.timing')}
            </p>
            <Button
              startIcon={UploadCloud}
              onClick={handleUpload}
              isLoading={uploading}
              disabled={pendingFiles.length === 0 || uploadDisabled}
            >
              {pendingFiles.length > 0 ? t('kb.uploadFiles', { count: pendingFiles.length }) : t('kb.uploadDocuments')}
            </Button>
          </div>
        </div>
      </Card>
      )}

      {/* A document can index perfectly and still never be read: its agent was
          deleted, deactivated, lost consult_kb, or had agent:kb_read stripped
          from its role. Nothing failed, so nothing else would say so. */}
      {(staleCount > 0 || orphanedCount > 0) && (
        <Alert
          variant={orphanedCount > 0 ? 'error' : 'warning'}
          title={staleCount > 0 ? t('kb.staleTitle') : t('kb.orphanedTitle')}
        >
          <span className="block">
            {staleCount > 0 && (
              <>
                {t('kb.stale', { count: staleCount })}
                {orphanedCount > 0 && ` ${t('kb.alsoOrphaned', { count: orphanedCount })}`}
              </>
            )}
            {staleCount === 0 && t('kb.orphaned', { count: orphanedCount })}
          </span>
          {canManage && (
            <Button className="mt-3" variant="outline" size="small" onClick={() => setReconciling(true)}>
              {t('kb.reviewFix')}
            </Button>
          )}
        </Alert>
      )}

      {/* Indexed with an older embedding model or chunking: agents still read
          it, but retrieval may be worse until it's indexed again. */}
      {outOfDate.length > 0 && (
        <Alert variant="warning" title={t('kb.outOfDateTitle', { count: outOfDate.length })}>
          <span className="block">{t('kb.outOfDateBody')}</span>
          {canManage && !serviceError && (
            <Button
              className="mt-3"
              variant="outline"
              size="small"
              startIcon={RefreshCw}
              isLoading={outOfDate.some((d) => reindexingIds.has(d.id))}
              onClick={() => handleReindex(outOfDate)}
            >
              {t('kb.reindexAll', { count: outOfDate.length })}
            </Button>
          )}
        </Alert>
      )}

      {/* Document table */}
      <Card padding="none" data-tour="kb-table">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3 sm:px-5">
          <h3 className="text-base font-semibold tracking-[-0.01em] text-ink">{t('kb.documents')}</h3>
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            {isPolling && (
              <span className="inline-flex items-center gap-1.5 text-accent-fg">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('kb.indexing')}
              </span>
            )}
            {loading ? (
              <Skeleton.Text size="xs" className="w-28" />
            ) : (
              <span>
                {t('kb.usage', { ready: readyCount, used: documents.length, max: KB_MAX_DOCUMENTS_PER_ORG })}
              </span>
            )}
          </div>
        </div>

        <Table>
          <Table.Header>
            <Table.Row hover={false}>
              <Table.Head>{t('kb.columns.document')}</Table.Head>
              <Table.Head>{t('kb.columns.size')}</Table.Head>
              {agentView && <Table.Head>{t('run.agents')}</Table.Head>}
              <Table.Head>{t('kb.columns.status')}</Table.Head>
              {agentView && <Table.Head>{t('kb.columns.chunks')}</Table.Head>}
              <Table.Head>{t('kb.columns.uploaded')}</Table.Head>
              <Table.Head className="text-end">{t('kb.columns.actions')}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {loading ? (
              <TableLoading
                rows={3}
                cells={[
                  <div key="f" className="flex items-center gap-2">
                    <Skeleton className="h-4 w-4 rounded" />
                    <Skeleton.Text className="w-56" />
                  </div>,
                  <Skeleton.Text key="s" size="xs" className="w-14" />,
                  agentView && (
                    <div key="a" className="px-1.5 py-1">
                      <Skeleton.Badge className="w-20" />
                    </div>
                  ),
                  <Skeleton.Badge key="st" className="w-16" />,
                  agentView && <Skeleton.Text key="c" className="w-6" />,
                  <Skeleton.Text key="u" size="xs" className="w-24" />,
                  canManage ? <Skeleton key="x" className="ms-auto h-8 w-10 rounded-lg" /> : <span key="x" />,
                ].filter(Boolean)}
              />
            ) : documents.length === 0 ? (
              <Table.Empty
                message={t('kb.emptyTitle')}
                description={t('kb.emptyBody')}
                icon={BookOpen}
                action={
                  canManage && !uploadDisabled && (
                    <Button
                      variant="secondary"
                      startIcon={UploadCloud}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {t('kb.uploadFirst')}
                    </Button>
                  )
                }
              />
            ) : (
              documents.map((doc) => (
                <Table.Row key={doc.id}>
                  <Table.Cell>
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-ink-subtle" />
                      <span className="truncate text-sm font-semibold text-ink" dir="auto">
                        {doc.filename}
                      </span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="whitespace-nowrap text-xs text-ink-muted">
                      {formatFileSize(doc.size || 0)}
                    </span>
                  </Table.Cell>
                  {agentView && (
                  <Table.Cell>
                    <DocumentRolesEditor
                      doc={doc}
                      agents={agents}
                      sentinel={sentinel}
                      onSave={(nextRoles) => handleRolesChange(doc, nextRoles)}
                      disabled={Boolean(serviceError) || !canManage}
                    />
                  </Table.Cell>
                  )}
                  <Table.Cell>
                    <StatusCell
                      document={doc}
                      canManage={canManage && !serviceError}
                      reindexing={reindexingIds.has(doc.id)}
                      onReindex={handleReindex}
                    />
                    {/* Separate from status on purpose: "ready" and orphaned can both be true. */}
                    {doc.orphaned && (
                      <Badge
                        variant="danger"
                        size="small"
                        className="mt-1"
                        title={t('kb.orphanedTip')}
                      >
                        {t('kb.orphanedBadge')}
                      </Badge>
                    )}
                  </Table.Cell>
                  {agentView && (
                  <Table.Cell>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm tabular-nums text-ink">
                        {doc.chunk_count ?? 0}
                      </span>
                      {/* A large file that produced almost nothing is usually a
                          scanned, image-only PDF. */}
                      {doc.status === 'ready' && doc.chunk_count <= 1 && (
                        <span
                          title={t('kb.fewChunks')}
                          aria-label={t('kb.fewChunks')}
                          className="text-warning-fg"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                  </Table.Cell>
                  )}
                  <Table.Cell>
                    <span className="block whitespace-nowrap text-xs text-ink-muted">
                      {formatUploadedAt(doc.created_at)}
                    </span>
                    {/* Kept while a re-index runs; null before the first one finishes. */}
                    <span className="block whitespace-nowrap text-[11px] text-ink-subtle">
                      {doc.indexed_at
                        ? t('kb.indexedAt', { when: formatUploadedAt(doc.indexed_at) })
                        : doc.indexed_at === null && t('kb.notIndexedYet')}
                    </span>
                  </Table.Cell>
                  <Table.Cell className="text-end">
                    <div className="flex justify-end gap-0.5">
                      <Button
                        variant="ghost"
                        size="small"
                        title={t('kb.download')}
                        aria-label={t('kb.downloadNamed', { name: doc.filename })}
                        isLoading={downloadingId === doc.id}
                        onClick={() => handleDownload(doc)}
                      >
                        {downloadingId !== doc.id && <Download className="h-4 w-4" aria-hidden="true" />}
                      </Button>
                      {/* Any time, not only when the index is out of date: a
                          fresh parse after the service changed, say. */}
                      {canManage && !serviceError && !getKbStatus(doc.status).spinner && (
                        <Button
                          variant="ghost"
                          size="small"
                          title={t('kb.reindex')}
                          aria-label={t('kb.reindexNamed', { name: doc.filename })}
                          isLoading={reindexingIds.has(doc.id)}
                          onClick={() => handleReindex(doc)}
                        >
                          {!reindexingIds.has(doc.id) && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                        </Button>
                      )}
                    {canManage && (
                        <Button
                          variant="ghost"
                          size="small"
                          title={t('kb.deleteDocument')}
                          aria-label={t('kb.deleteNamed', { name: doc.filename })}
                          onClick={() => setDocumentToDelete(doc)}
                        >
                          <Trash2 className="h-4 w-4 text-danger-fg" />
                        </Button>
                    )}
                    </div>
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </Card>

      {documents.some((doc) => doc.status === 'failed') && (
        <Alert variant="warning" title={t('kb.failedTitle')} showIcon>
          <span className="flex items-start gap-2">
            <Terminal className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {t('kb.failedBody')}
            </span>
          </span>
        </Alert>
      )}

      {reconciling && (
        <ReconcileModal
          agents={agents}
          onClose={() => setReconciling(false)}
          onDone={() => {
            setReconciling(false);
            fetchDocuments({ silent: true });
          }}
        />
      )}

      <ConfirmationModal
        isOpen={Boolean(documentToDelete)}
        onClose={() => setDocumentToDelete(null)}
        onConfirm={handleDelete}
        title={t('kb.confirmTitle')}
        message={documentToDelete ? t('kb.confirmBody', { name: documentToDelete.filename }) : ''}
        confirmText={t('kb.deleteDocument')}
        destructive
        isLoading={deleting}
      />
    </div>
  );
};

export default KnowledgeBase;
