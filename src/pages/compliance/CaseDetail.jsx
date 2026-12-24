import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ArrowRight,
  UserPlus,
  Shield,
  FileText,
  Lock,
  MessageSquare,
  Clock,
  Send,
  Route,
  ShieldAlert,
  EyeOff,
  Building2,
  Scale,
  MessageSquarePlus,
} from "lucide-react";
import Card from "../../components/ui/Card";
import RequestInfoModal from "../../components/reports/RequestInfoModal";
import InterviewsCard from "../../components/interviews/InterviewsCard";
import Skeleton from '../../components/ui/Skeleton';
import Button from "../../components/ui/Button";
import Badge, { StatusBadge, PriorityBadge } from "../../components/ui/Badge";
import { Textarea } from "../../components/ui/Input";
import { reportsAPI, messagesAPI, usersAPI } from "../../api";
import { noTypeLabel, useReportTypeNames } from "../../hooks/useReportTypeNames";
import { useCan } from "../../hooks/useCan";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useOrgRoles, roleCanWorkReports } from "../../hooks/useOrgRoles";
import { PERM } from "../../utils/permissions";
import { parseServerDate } from "../../utils/formatters";
import { intlLocale } from "../../utils/locale";
import VoiceAnswers from '../../components/reports/VoiceAnswers';
import DigestPanel from '../../components/reports/DigestPanel';
import AiSkippedNotice from '../../components/reports/AiSkippedNotice';
import { aiSkippedOf } from '../../utils/aiSwitches';
import EscalationPreview from '../../components/reports/EscalationPreview';
import EscalationRecord, { hasEscalationRecord } from '../../components/reports/EscalationRecord';
import { staffPath } from '../../utils/navigation';
import LinkedCasesCard from '../../components/reports/LinkedCasesCard';
import EvidenceFile from '../../components/reports/EvidenceFile';
import TasksCard from '../../components/reports/TasksCard';
import Modal from '../../components/ui/Modal';
import ExclusionsCard from '../../components/reports/ExclusionsCard';
import RetaliationCard from '../../components/reports/RetaliationCard';
import TransferCaseModal from '../../components/reports/TransferCaseModal';
import RegulatoryDecisionsCard from '../../components/reports/RegulatoryDecisionsCard';
import CheckinsCard from '../../components/reports/CheckinsCard';
import OutcomeCard from '../../components/reports/OutcomeCard';
import { useAuthStore } from '../../store/authStore';
import { getReportDescription, getReportTitle } from '../../utils/reports';
import { toast } from 'react-toastify';
import { formatRelativeTime, formatDateTime } from "../../utils/formatters";
import useSEO from "../../hooks/useSEO";
import { normalizeListResponse } from '../../utils/pagination';
import { formatAnswer, orderedAnswers, questionsByName } from '../../utils/reportAnswers';
import { useReportForm } from '../../hooks/useReportForm';
import GoverningType from '../../components/reports/GoverningType';
import CaseEntity from '../../components/reports/CaseEntity';
import CaseReporter from '../../components/reports/CaseReporter';
import FlagBadge from '../../components/reports/FlagBadge';
import RoutingReason, { hasRoutingReason } from '../../components/reports/RoutingReason';
import { describeError, errorSummary } from '../../utils/errors';
import Alert from '../../components/ui/Alert';
import { MaskedValue, RetaliationBadge, TestBadge, TierBadge, isAutoAssigned, maskedKeys, slaClock } from '../../components/reports/CaseGovernance';
import { CaseNotices, DeadlinesCard, DisposedCase, RecordsCard, TestCaseCard, isDisposed } from '../../components/reports/CasePanels';
import CaseTierCard from '../../components/reports/CaseTier';
import { HistoryEntry, HistoryIcon } from '../../components/reports/CaseHistory';

/** The permission that clears a role for a case's confidentiality level. */
const TIER_CLEARANCE = {
  confidential: PERM.reportReadConfidential,
  restricted: PERM.reportReadRestricted,
};

// Labels come from common:reportStatus.<value>.
const STATUS_OPTIONS = ["pending", "in_progress", "resolved", "closed"];

/** The case page while it loads: the same cards and grid, data stubbed. */
const CaseDetailSkeleton = ({ showDigest, showEscalation, showActions, onBack }) => {
  const { t } = useTranslation("cases");
  return (
  <div className="space-y-6" aria-busy="true">
    <Button variant="ghost" size="small" onClick={onBack}>
      <ArrowLeft className="h-4 w-4 me-1" aria-hidden="true" /> {t("common:actions.back")}
    </Button>
    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
      <div className="flex flex-col">
        <Skeleton.Text size="xl" className="w-44" />
        <Skeleton.Text className="w-28" />
      </div>
      <div className="flex gap-2">
        {showActions && <Skeleton.Button className="w-24" />}
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card>
          <Card.Header>
            <Card.Title>{t("detail.originalSubmission")}</Card.Title>
            <Skeleton.Text className="w-56" />
          </Card.Header>
          <Card.Content className="space-y-4">
            <Skeleton.Text size="base" className="w-2/3" />
            <div className="bg-subtle p-4 rounded-lg border border-line-subtle">
              <Skeleton.Lines size="base" lines={4} />
            </div>
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-lg bg-subtle px-3 py-2.5">
                  <Skeleton.Text size="xs" className="w-28" />
                  <Skeleton.Text className="w-3/4" />
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>

        <Card>
          <Card.Header>
            <Card.Title className="flex items-center">
              <FileText className="h-5 w-5 me-2 text-accent-fg" aria-hidden="true" />
              {t("detail.evidence")}
            </Card.Title>
          </Card.Header>
          <Card.Content className="space-y-4">
            {showDigest && (
              <div className="space-y-2 rounded-xl border border-line-subtle p-4">
                <Skeleton.Text className="w-48" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/6" />
              </div>
            )}
            <Skeleton className="h-14 w-full rounded-lg sm:w-1/2" />
          </Card.Content>
        </Card>

        <Card>
          <Card.Header className="flex items-center justify-between border-b border-line-subtle">
            <Card.Title className="flex items-center">
              <Clock className="h-5 w-5 me-2 text-accent-fg" aria-hidden="true" />
              {t("detail.timeline")}
            </Card.Title>
          </Card.Header>
          <Card.Content className="pt-6">
            <div className="flex gap-3">
              <Skeleton.Circle size="h-8 w-8" />
              <div className="flex-1">
                <Skeleton.Text className="w-32" />
                <Skeleton.Text size="xs" className="mt-0.5 w-40" />
                <Skeleton.Text className="mt-2 w-3/4" />
              </div>
            </div>
          </Card.Content>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <Card.Header>
            <Card.Title>{t("detail.caseDetails")}</Card.Title>
          </Card.Header>
          <Card.Content className="space-y-6">
            {[t("detail.status"), t("detail.priority"), t("detail.assignedTo")].map((label, index) => (
              <div key={label} className="space-y-1">
                <p className="text-xs font-semibold text-ink-muted uppercase">{label}</p>
                {index < 2 ? <Skeleton.Badge className="w-20" /> : <Skeleton.Text className="w-28" />}
              </div>
            ))}
          </Card.Content>
        </Card>

        {showEscalation && (
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Route className="h-4 w-4 text-accent-fg" aria-hidden="true" />
                {t("escalationPreview.title")}
              </Card.Title>
              <Card.Description>{t("escalationPreview.description")}</Card.Description>
            </Card.Header>
            <Card.Content>
              <div className="flex flex-col gap-2">
                <Skeleton.Badge className="w-24" />
                <Skeleton.Text className="w-full" />
                <Skeleton.Text className="w-2/3" />
              </div>
            </Card.Content>
          </Card>
        )}

      </div>
    </div>
  </div>
  );
};

const CaseDetail = () => {
  const { t } = useTranslation("cases");
  const { id, orgSlug } = useParams();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  // The type's name, from the shared cached list; never holds up the case.
  const { typeName: typeNameOf, isAiReport } = useReportTypeNames();
  const [messages, setMessages] = useState([]);
  // Case events (tier changes, routing, acknowledgement) for the timeline.
  const [history, setHistory] = useState([]);
  // Bumped by changes that add a history item without touching the case
  // itself (linking cases, XPAI-167), so the timeline is read again.
  const [historyBump, setHistoryBump] = useState(0);
  const [transferring, setTransferring] = useState(false); // XPAI-160
  const [requestingInfo, setRequestingInfo] = useState(false); // XPAI-211
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [messageText, setMessageText] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  // Legally privileged internal note (XPAI-162): note:privileged holders only.
  const [isPrivileged, setIsPrivileged] = useState(false);
  const [privilegeOff, setPrivilegeOff] = useState(null); // the note whose mark is being removed
  const [privilegeBusy, setPrivilegeBusy] = useState(null);
  const [loading, setLoading] = useState(true);
  // A 404 is an ordinary "not found". It is also what a person locked out of
  // a case by an escalation rule gets, so nothing here may hint otherwise.
  const [notFound, setNotFound] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  // XPAI-166: what's missing before the case may close (from the findings card),
  // and the refusal when someone tried anyway.
  const outcomeRef = useRef(null);
  const [closeCheck, setCloseCheck] = useState(null);
  const [closeBlock, setCloseBlock] = useState(null);
  const assignDialogRef = useRef(null);
  useDialogFocus(assignDialogRef, showAssignModal);
  const can = useCan();
  // The receiving unit (no case:investigate, XPAI-156) doesn't see findings,
  // the outcome or the evidence locker; the server refuses them with 403
  // investigation_only.
  const canInvestigate = can(PERM.caseInvestigate);
  const canPrivileged = can(PERM.notePrivileged);

  // Mark a note privileged, or remove the mark (asked to confirm first: it
  // makes the note visible to everyone who reads internal notes).
  const setNotePrivilege = async (msg, value) => {
    const noteId = msg?.id || msg?._id || msg?.message_id;
    if (!noteId || !report?.report_number) return;
    setPrivilegeBusy(noteId);
    try {
      const saved = await messagesAPI.setPrivilege(report.report_number, noteId, value);
      setMessages((prev) =>
        prev.map((m) => ((m?.id || m?._id || m?.message_id) === noteId ? { ...m, ...(saved || {}), is_privileged: value } : m)),
      );
      toast.success(value ? t("timeline.privilege.marked") : t("timeline.privilege.removed"));
      setPrivilegeOff(null);
    } catch (error) {
      const code = error?.response?.data?.detail?.code;
      toast.error(code === "privilege_required" ? t("timeline.privilege.required") : errorSummary(error));
    } finally {
      setPrivilegeBusy(null);
    }
  };
  const currentUserId = useAuthStore((s) => s.user?.id);
  const canAssignReports = can(PERM.reportManage);
  const canUpdateStatus = can(PERM.reportManage);
  const canSendMessages = can(PERM.messageCreate);
  // Roles are organization-defined, so who can take a case comes from the
  // organization's own role list rather than a fixed table: anyone whose role
  // can open the report once it is theirs.
  const { roles: orgRoles, nameFor, loading: rolesLoading } = useOrgRoles({ enabled: canAssignReports });
  // Both lists feed the assign modal; until they're in, it shows placeholders
  // rather than "No eligible assignees".
  const assigneesLoading = usersLoading || rolesLoading;
  const assignableUsers = useMemo(() => {
    const assigneeRoles = new Set(orgRoles.filter(roleCanWorkReports).map((role) => role.code));
    return users.filter((user) => assigneeRoles.has(user.role));
  }, [users, orgRoles]);
  // Why a person can't take this case, worked out before asking the server:
  // their role isn't cleared for its level, or they filed it. (Exclusions are
  // left to the server's refusal — nothing may hint at who is excluded.)
  const assignBlockFor = useCallback(
    (person) => {
      const needs = TIER_CLEARANCE[report?.confidentiality_tier];
      // Unknown for a non-admin (trimmed role list): the server decides.
      const rolePermissions = orgRoles.find((role) => role.code === person.role)?.permissions;
      if (needs && Array.isArray(rolePermissions) && !rolePermissions.includes(needs)) {
        return t(`assign.notCleared.${report.confidentiality_tier}`, { defaultValue: t("assign.notClearedOther", { tier: report.confidentiality_tier }) });
      }
      const reporterId = report?.reporter_id || report?.user_id || report?.submitted_by?.id;
      if (reporterId && String(reporterId) === String(person.id)) return t("assign.isReporter");
      return null;
    },
    [orgRoles, report, t],
  );

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const reportData = await reportsAPI.getReport(id, { quiet: true });

      setReport(reportData);
      if (isDisposed(reportData)) return;
      const reportNumber = reportData?.report_number || reportData?.reportNumber || id;
      // The chat answers 404 for a case this person can't open, exactly like
      // the case itself — so treat it the same way.
      const messagesData = await messagesAPI.getReportMessages(reportNumber, true, null, { quiet: true });
      setMessages(messagesData);

      // Users for assignee/assigner display and the assignment modal. Loaded
      // in the background so the case shows without waiting on the whole
      // user list; fail-soft for roles that can't list users.
      usersAPI
        .getAllUsers()
        .then((usersData) => setUsers(normalizeListResponse(usersData).items))
        .catch(() => setUsers([]))
        .finally(() => setUsersLoading(false));
    } catch (error) {
      if (error?.response?.status === 404) {
        setReport(null);
        setNotFound(true);
      } else {
        console.error("Error fetching report detail:", error);
        toast.error(t("detail.loadFailed"));
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  // After the platform sent the reporter a message for us (XPAI-211): read
  // the case, its messages and history again without the page skeleton.
  const reloadAfterMessage = useCallback(async () => {
    try {
      const fresh = await reportsAPI.getReport(id, { quiet: true });
      setReport(fresh);
      const number = fresh?.report_number;
      if (number) setMessages(await messagesAPI.getReportMessages(number, true, null, { quiet: true }));
    } catch {
      // The next full load shows it; the toast already said it was sent.
    }
    setHistoryBump((n) => n + 1);
  }, [id]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Case events for the timeline (XPAI-155), for whoever sees internal
  // notes. Reloaded when the case changes (a tier change, an assignment).
  const canSeeHistory = can(PERM.messageReadInternal);
  const historyKey = report ? `${report.id}|${historyBump}|${report.updated_at}|${report.confidentiality_tier}|${report.assigned_to}|${report.status}` : null;
  useEffect(() => {
    if (!historyKey || !canSeeHistory) {
      setHistory([]);
      return undefined;
    }
    let live = true;
    reportsAPI
      .getCaseHistory(id)
      .then((items) => live && setHistory(items))
      .catch(() => live && setHistory([]));
    return () => {
      live = false;
    };
  }, [id, historyKey, canSeeHistory]);

  // The form this report was filed against (its pinned version): labels,
  // order, option labels and sensitivity of its answers.
  const reportForm = useReportForm(report);
  const typeQuestions = useMemo(() => questionsByName(reportForm), [reportForm]);

  const handleUpdateStatus = async (newStatus) => {
    if (!canUpdateStatus) {
      toast.error(t("detail.statusNotAllowed"));
      return;
    }
    if (!STATUS_OPTIONS.includes(newStatus)) {
      toast.error(t("detail.statusInvalid"));
      return;
    }
    if (report?.status === newStatus) {
      return;
    }

    setUpdating(true);
    setCloseBlock(null);
    try {
      const updated = await reportsAPI.updateReport(report?.id || id, { status: newStatus }, { quiet: true });
      // XPAI-211: closing sends the reporter the closure message, unless they
      // were recorded as unreachable; `closure_message` says it went.
      toast.success(newStatus === "closed" && updated?.closure_message ? t("detail.closedMessaged") : t("detail.statusUpdated"));
      fetchReport();
      // Closing or reopening changes what the findings card allows.
      outcomeRef.current?.reload();
    } catch (error) {
      const { code } = describeError(error);
      // XPAI-166: closing needs an outcome and a feedback record.
      if (code === "outcome_required" || code === "feedback_required") {
        const detail = error?.response?.data?.detail || {};
        setCloseBlock(Array.isArray(detail.missing) && detail.missing.length ? detail.missing : [code === "outcome_required" ? "outcome" : "feedback"]);
        outcomeRef.current?.reload();
      } else {
        toast.error(errorSummary(error));
      }
    } finally {
      setUpdating(false);
    }
  };

  const getUserNameFromRef = useCallback((userRef) => {
    if (!userRef) return t("owner.unassigned");
    if (typeof userRef === "object") {
      return userRef.full_name || userRef.username || userRef.email || t("detail.unknownUser");
    }
    const foundUser = users.find((user) => String(user.id) === String(userRef));
    return foundUser?.full_name || foundUser?.username || String(userRef);
  }, [users, t]);

  const resolveMessageTimestamp = (msg) => {
    const raw =
      msg?.timestamp ??
      msg?.created_at ??
      msg?.createdAt ??
      msg?.updated_at ??
      msg?.updatedAt;
    if (!raw) return null;

    return parseServerDate(raw);
  };

  // Messages and case events in one list, oldest first. Each kind is
  // already in order; a row without a time keeps its place in its own list.
  const timeline = (() => {
    const rows = [
      ...messages.map((msg, i) => ({ key: `m-${msg.id || i}`, kind: 'message', msg, at: resolveMessageTimestamp(msg), order: i })),
      ...history.map((item, i) => ({ key: `h-${i}`, kind: 'event', item, at: parseServerDate(item.at), order: i })),
    ];
    const time = (row) => (row.at instanceof Date && !Number.isNaN(row.at.getTime()) ? row.at.getTime() : null);
    return rows.sort((a, b) => {
      const ta = time(a);
      const tb = time(b);
      if (ta !== null && tb !== null && ta !== tb) return ta - tb;
      if (a.kind === b.kind) return a.order - b.order;
      return 0;
    });
  })();

  const handleSendMessage = async () => {
    if (!messageText.trim()) return;
    if (!report?.report_number) {
      toast.error(t("detail.noReportNumber"));
      return;
    }

    setSendingMessage(true);
    try {
      const payload = {
        content: messageText.trim(),
        report_number: report.report_number,
        is_internal: isInternal,
        ...(isInternal && isPrivileged && canPrivileged ? { is_privileged: true } : {}),
      };
      const created = await messagesAPI.sendMessage(payload, { quiet: true });
      setMessages((prev) =>
        [...prev, created].sort(
          (a, b) => (a?.timestamp || 0) - (b?.timestamp || 0),
        ),
      );
      setMessageText("");
      setIsPrivileged(false);
      toast.success(isInternal ? t("timeline.noteAdded") : t("timeline.messageSent"));
      // The first reply to the reporter records the acknowledgement; fetch
      // the case again so the deadline shows as met.
      if (!isInternal && !slaClock(report, "acknowledge")?.done_at) fetchReport();
    } catch (error) {
      if (error?.response?.status === 404) {
        setReport(null);
        setNotFound(true);
        return;
      }
      toast.error(errorSummary(error));
    } finally {
      setSendingMessage(false);
    }
  };

  const handleAssign = async (userId) => {
    if (!canAssignReports) {
      toast.error(t("assign.notAllowed"));
      return;
    }

    if (!assignableUsers.some((user) => String(user.id) === String(userId))) {
      toast.error(t("assign.wrongRole"));
      return;
    }

    setUpdating(true);
    try {
      await reportsAPI.updateReport(report?.id || id, { assigned_to: userId }, { quiet: true });
      setShowAssignModal(false);
      toast.success(t("assign.assigned"));
      fetchReport();
    } catch (error) {
      // An entity admin can only hold their own entity's cases, never a
      // tenant-level one (ENTITY_ADMIN.md §2).
      if (error?.response?.data?.detail?.code === 'assignee_out_of_scope') {
        toast.error(t("assign.outOfScope"));
        return;
      }
      // Not cleared for the case's level, excluded from it, or its reporter —
      // the server's sentence says which.
      toast.error(errorSummary(error));
    } finally {
      setUpdating(false);
    }
  };

  // Dynamic title/description. Using the hook (instead of <SEO />) keeps it out
  // of the early-return branches below, so it stays mounted across loading states.
  useSEO({
    enabled: !loading && !!report,
    title: report
      ? [t("disposed.caseNumber", { number: report.report_number || id }), getReportTitle(report)].filter(Boolean).join(' — ')
      : '',
    description: report?.description,
    noIndex: true, // authenticated case data must never be indexed
  });

  // Only the first load shows the skeleton; a refresh after a change keeps
  // the case on screen.
  if (loading && !report) {
    return (
      <CaseDetailSkeleton
        showDigest={can(PERM.agentSummaryRead)}
        showEscalation={can(PERM.hierarchyManage)}
        showActions={canAssignReports}
        onBack={() => navigate(-1)}
      />
    );
  }

  if (!report) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-base font-semibold text-ink">{notFound ? t("detail.notFound") : t("detail.couldNotLoad")}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {notFound ? t("detail.notFoundHint") : t("detail.couldNotLoadHint")}
        </p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mt-4 text-sm font-semibold text-link hover:underline"
        >
          {t("detail.goBack")}
        </button>
      </div>
    );
  }

  // null until the type list arrives — shown as a placeholder, never as a guess.
  const typeName = typeNameOf(report);

  if (isDisposed(report)) {
    return <DisposedCase report={report} typeName={typeName || t("detail.reportFallback")} onBack={() => navigate(-1)} />;
  }

  // Both optional: written by the voice agent when it files a report, absent
  // on plenty of others. Shown only when present.
  const reportTitle = getReportTitle(report);
  const reportDescription = getReportDescription(report);
  const masked = maskedKeys(report);
  const isSensitive = (key) => {
    const kind = typeQuestions?.get(key)?.sensitive_data_class;
    return Boolean(kind) && kind !== "none";
  };
  // Answers in clear that are marked sensitive: this view was logged.
  const viewingLogged =
    can(PERM.reportReadSensitive) && Object.keys(report.form_data || {}).some((key) => isSensitive(key) && !masked.has(key));
  const ackOutstanding = !slaClock(report, "acknowledge")?.done_at;

  return (
    <div className="space-y-6">
      {/* Header */}
      <Button variant="ghost" size="small" onClick={() => navigate(-1)}>
        <ArrowLeft className="h-4 w-4 me-1" aria-hidden="true" /> {t("common:actions.back")}
      </Button>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-4">
          <div className="flex flex-col">
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold text-ink">
              {t("disposed.caseNumber", { number: report.report_number })}
              <TierBadge tier={report.confidentiality_tier} size="medium" />
              <TestBadge report={report} size="medium" />
              <RetaliationBadge report={report} size="medium" />
            </h2>
            <p className="text-sm text-ink-muted">
              {typeName ? <span dir="auto">{typeName}</span> : <Skeleton.Text className="w-32" />}
              {typeName && typeName !== noTypeLabel() && isAiReport(report) && (
                <span className="text-ink-subtle"> · {t("detail.viaAi")}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Move the case to another entity (XPAI-160). */}
          {can(PERM.reportTransferEntity) && (
            <Button variant="secondary" startIcon={Building2} onClick={() => setTransferring(true)}>
              {t("transfer.button")}
            </Button>
          )}
          {/* Ask the reporter for more (XPAI-211). */}
          {canUpdateStatus && report.status !== "closed" && (
            <Button variant="secondary" startIcon={MessageSquarePlus} onClick={() => setRequestingInfo(true)}>
              {t("requestInfo.button")}
            </Button>
          )}
          {canAssignReports && (
            <Button
              variant="secondary"
              startIcon={UserPlus}
              onClick={() => setShowAssignModal(true)}
            >
              {t("assign.button")}
            </Button>
          )}
          {/* Without report:manage the status is shown, not offered (XPAI-49). */}
          {!canUpdateStatus && <StatusBadge status={report.status} />}
          {canUpdateStatus && (
          <select
            aria-label={t("detail.caseStatus")}
            className="border-line-strong rounded-lg shadow-sm focus:ring-accent-ring focus:border-line-accent text-sm px-3 py-2"
            value={report.status}
            onChange={(e) => handleUpdateStatus(e.target.value)}
            disabled={updating}
          >
            {STATUS_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value === "closed" && report.status !== "closed" && closeCheck && !closeCheck.can_close
                  ? t("outcome.closedNeeds")
                  : t(`common:reportStatus.${value}`)}
              </option>
            ))}
          </select>
          )}
        </div>
      </div>

      <CaseNotices report={report} />

      {closeBlock && (
        <Alert variant="warning" title={t("outcome.cantClose")} dismissible onDismiss={() => setCloseBlock(null)}>
          <ul className="list-disc ps-5">
            {closeBlock.map((m) => <li key={m}>{t(`outcome.missing.${m}`, { defaultValue: m })}</li>)}
          </ul>
          <button
            type="button"
            className="mt-2 text-sm font-medium text-link underline underline-offset-2"
            onClick={() => {
              const card = document.getElementById("case-outcome");
              card?.scrollIntoView({ behavior: "smooth", block: "start" });
              card?.focus({ preventScroll: true });
            }}
          >
            {t("outcome.goToFindings")}
          </button>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Report Summary */}
          <Card>
            <Card.Header>
              <Card.Title>{t("detail.originalSubmission")}</Card.Title>
              <Card.Description>
                {t("detail.submittedOn", { date: parseServerDate(report.created_at)?.toLocaleString(intlLocale()) || t("detail.notAvailable") })}
              </Card.Description>
            </Card.Header>
            <Card.Content className="space-y-4">
              {reportTitle && (
                <h3 className="text-base font-semibold text-ink wrap-break-word" dir="auto">
                  {reportTitle}
                </h3>
              )}

              {reportDescription && (
                <div className="bg-subtle p-4 rounded-lg border border-line-subtle">
                  <p className="text-ink whitespace-pre-wrap wrap-break-word" dir="auto">
                    {reportDescription}
                  </p>
                </div>
              )}

              {/* Collected by the voice agent. Preferred over the flat
                  form_data map: it keeps the question as it was asked and
                  distinguishes a declined answer from a missing one. */}
              <VoiceAnswers report={report} masked={masked} />

              {/* Custom Questionnaire Answers */}
              {report.form_data && Object.keys(report.form_data).length > 0 && (
                <div className="mt-6 space-y-4">
                  <h4 className="text-sm font-semibold text-ink">
                    {t("detail.additionalDetails")}
                  </h4>
                  {viewingLogged && (
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {t("detail.sensitiveLogged")}
                    </p>
                  )}
                  {masked.size > 0 && (
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {t("detail.sensitiveHidden")}
                    </p>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {orderedAnswers(report.form_data, reportForm).map(({ key, value, label, question }) => (
                      <div key={key} className="space-y-1">
                        <p className="text-xs font-medium text-ink-muted uppercase" dir="auto">
                          {label}
                        </p>
                        {masked.has(key) ? (
                          <MaskedValue value={value} />
                        ) : (
                          <p className="text-sm text-ink wrap-break-word" dir="auto">{formatAnswer(value, question)}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card.Content>
          </Card>

          {/* Evidence, with the AI summary of it. The summarizer reads the
              attached files only, so its digest belongs here rather than at
              the top of the case, where it would read as a summary of the
              whole report. Gated on agent:summary_read, deliberately not
              agent:read: reading a summary is not administering the agents. */}
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center">
                <FileText className="h-5 w-5 me-2 text-accent-fg" aria-hidden="true" />
                {t("detail.evidence")}
                {report.attachments?.length > 0 && (
                  <span className="ms-2 text-sm font-normal text-ink-muted">{report.attachments.length}</span>
                )}
              </Card.Title>
            </Card.Header>
            <Card.Content className="space-y-4">
              {/* XPAI-142: AI switched off for this case; no summary will come. */}
              <AiSkippedNotice skipped={aiSkippedOf(report)} />
              {can(PERM.agentSummaryRead) && report.attachments?.length > 0 &&
                !aiSkippedOf(report).some((s) => s.feature === 'triage') && (
                <DigestPanel
                  embedded
                  reportId={report.id || id}
                  attachmentCount={report.attachments.length}
                  canReadRun={can(PERM.agentRead)}
                />
              )}
              {report.attachments && report.attachments.length > 0 ? (
                <ul className="space-y-2">
                  {report.attachments.map((file, idx) => (
                    <EvidenceFile key={file.key || idx} file={file} reportNumber={report.report_number} canInvestigate={canInvestigate} />
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-sm text-ink-muted">
                  {t("detail.noEvidence")}
                  {can(PERM.agentSummaryRead) && ` ${t("detail.noEvidenceSummary")}`}
                </p>
              )}
            </Card.Content>
          </Card>

          {/* Findings, actions and feedback to the reporter (XPAI-166). */}
          {/* Investigation tasks (XPAI-162): investigators who read internal notes. */}
          {canInvestigate && can(PERM.messageReadInternal) && (
            <TasksCard
              report={report}
              users={users}
              canManage={can(PERM.reportManage)}
              onChanged={() => setHistoryBump((n) => n + 1)}
            />
          )}

          {/* Interview records (XPAI-165): investigation material, staff only. */}
          {canInvestigate && can(PERM.messageReadInternal) && (
            <InterviewsCard
              report={report}
              canManage={can(PERM.reportManage)}
              onChanged={() => setHistoryBump((n) => n + 1)}
            />
          )}

          {canInvestigate && (
            <OutcomeCard
              ref={outcomeRef}
              report={report}
              canManage={can(PERM.reportManage)}
              onCheck={(check) => {
                setCloseCheck(check);
                // A refused close left a banner listing what was missing; keep
                // it in step as those are done, and clear it once nothing is
                // missing (XPAI-166).
                if (check) setCloseBlock((prev) => (!prev ? prev : check.can_close ? null : check.missing?.length ? check.missing : prev));
              }}
              onChanged={() => setHistoryBump((n) => n + 1)}
            />
          )}

          {/* Investigation Timeline */}
          <Card>
            <Card.Header className="flex items-center justify-between border-b border-line-subtle">
              <Card.Title className="flex items-center">
                <Clock className="h-5 w-5 me-2 text-accent-fg" aria-hidden="true" />
                {t("detail.timeline")}
              </Card.Title>
            </Card.Header>
            <Card.Content className="pt-6">
              <div className="flow-root">
                <ul className="-mb-8">
                  {timeline.length === 0 ? (
                    <li className="text-center py-4 text-ink-muted text-sm italic">{t("timeline.empty")}</li>
                  ) : (
                    timeline.map(({ key, kind, msg, item, at }, idx) => (
                      <li key={key}>
                        <div className="relative pb-8">
                          {idx !== timeline.length - 1 && (
                            <span className="absolute top-4 start-4 -ms-px h-full w-0.5 bg-active" aria-hidden="true" />
                          )}
                          {kind === 'event' ? (
                            <div className="relative flex gap-3">
                              <div>
                                <HistoryIcon type={item.type} />
                              </div>
                              <HistoryEntry item={item} nameFor={nameFor} when={formatDateTime(at)} />
                            </div>
                          ) : (
                          <div className="relative flex gap-3">
                            <div>
                              <span className={`h-8 w-8 rounded-full flex items-center justify-center ring-8 ring-surface ${msg.is_privileged ? 'bg-danger-soft' : msg.is_internal ? 'bg-warning-soft' : 'bg-accent-soft'
                                }`}>
                                {msg.is_privileged ? (
                                  <Scale className="h-4 w-4 text-danger-fg" aria-hidden="true" />
                                ) : msg.is_internal ? (
                                  <Lock className="h-4 w-4 text-warning-fg" />
                                ) : (
                                  <MessageSquare className="h-4 w-4 text-accent-fg" />
                                )}
                              </span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <div>
                                  <div className="text-sm">
                                    <span className="font-medium text-ink" dir="auto">
                                      {msg?.sender?.name ||
                                        msg?.sender_name ||
                                        msg?.sender?.email ||
                                        msg?.sender?.id ||
                                        t("timeline.system")}
                                    </span>
                                    {msg.is_internal && (
                                      <span className="ms-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-warning-soft text-warning-fg">
                                        {t("timeline.internalBadge")}
                                      </span>
                                    )}
                                    {msg.is_privileged && (
                                      <span className="ms-1.5 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-danger-soft text-danger-fg">
                                        {t("timeline.privilege.badge")}
                                      </span>
                                    )}
                                    {/* Sent from a message template (XPAI-211). */}
                                    {msg.template && (
                                      <span className="ms-1.5 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-info-soft text-info-fg">
                                        {t("timeline.templateBadge")}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-xs text-ink-muted">
                                    {formatDateTime(resolveMessageTimestamp(msg))}
                                  </p>
                                </div>
                              </div>
                              <div className={`mt-2 text-sm text-ink-secondary ${msg.is_privileged ? 'rounded-lg border border-danger-line bg-danger-soft px-3 py-2' : ''}`}>
                                <p className="whitespace-pre-wrap wrap-break-word" dir="auto">
                                  {msg.content || msg.text || t("timeline.noContent")}
                                </p>
                              </div>
                              {msg.is_internal && canPrivileged && (
                                <button
                                  type="button"
                                  className="mt-1.5 min-h-6 text-xs font-medium text-link hover:underline disabled:opacity-60"
                                  disabled={privilegeBusy === (msg?.id || msg?._id || msg?.message_id)}
                                  onClick={() => (msg.is_privileged ? setPrivilegeOff(msg) : setNotePrivilege(msg, true))}
                                >
                                  {msg.is_privileged ? t("timeline.privilege.remove") : t("timeline.privilege.mark")}
                                </button>
                              )}
                            </div>
                          </div>
                          )}
                        </div>
                      </li>
                    ))
                  )}
                </ul>
              </div>

              {/* Add Note Input: only with message:create (XPAI-49). */}
              {canSendMessages && (
              <div className="mt-8 pt-6 border-t border-line-subtle">
                <div className="flex items-start gap-4">
                  <div className="flex-1">
                    {can(PERM.messageReadInternal) && (
                      <div className="flex items-center gap-4 mb-2" role="radiogroup" aria-label={t("timeline.messageKind")}>
                        <label className="flex items-center text-xs font-medium text-ink-secondary cursor-pointer">
                          <input
                            type="radio"
                            className="me-1 text-accent-fg focus:ring-accent-ring"
                            checked={isInternal}
                            onChange={() => setIsInternal(true)}
                          />
                          {t("timeline.internalNote")}
                        </label>
                        <label className="flex items-center text-xs font-medium text-ink-secondary cursor-pointer">
                          <input
                            type="radio"
                            className="me-1 text-accent-fg focus:ring-accent-ring"
                            checked={!isInternal}
                            onChange={() => setIsInternal(false)}
                          />
                          {t("timeline.publicMessage")}
                        </label>
                      </div>
                    )}
                    <Textarea
                      placeholder={isInternal ? t("timeline.notePlaceholder") : t("timeline.messagePlaceholder")}
                      aria-label={isInternal ? t("timeline.internalNote") : t("timeline.publicMessage")}
                      dir="auto"
                      rows={3}
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                    />
                    {isInternal && canPrivileged && (
                      <label className="mt-2 flex items-start gap-2 text-xs font-medium text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 rounded border-line-strong text-accent-fg focus:ring-accent-ring"
                          checked={isPrivileged}
                          onChange={(e) => setIsPrivileged(e.target.checked)}
                        />
                        <span>
                          {t("timeline.privilege.checkbox")}
                          <span className="block font-normal text-ink-muted">{t("timeline.privilege.checkboxHint")}</span>
                        </span>
                      </label>
                    )}
                    {!isInternal && ackOutstanding && (
                      <p className="mt-1.5 text-xs text-ink-muted">
                        {t("timeline.firstReplyAck")}
                      </p>
                    )}
                    <div className="flex justify-between items-center mt-3">
                      <Button
                        variant="secondary"
                        size="small"
                        startIcon={Send}
                        onClick={handleSendMessage}
                        disabled={sendingMessage || !messageText.trim()}
                        isLoading={sendingMessage}
                      >
                        {isInternal ? t("timeline.addNote") : t("timeline.sendMessage")}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
              )}
            </Card.Content>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <Card>
            <Card.Header>
              <Card.Title>{t("detail.caseDetails")}</Card.Title>
            </Card.Header>
            <Card.Content className="space-y-6">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-ink-muted uppercase">
                  {t("detail.status")}
                </p>
                <StatusBadge status={report.status} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-ink-muted uppercase">
                  {t("detail.priority")}
                </p>
                <PriorityBadge priority={report.priority} />
              </div>
              {/* Flags from the report type's regulatory trigger and from
                  routing rules (ROUTING_RULES.md §7). */}
              {Array.isArray(report.flags) && report.flags.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-ink-muted uppercase">{t("detail.flags")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {report.flags.map((flag, i) => <FlagBadge key={`${flag.code}-${i}`} flag={flag} size="medium" />)}
                  </div>
                </div>
              )}
              {/* Who filed it: anonymous, or a verified named / confidential reporter (SSO.md §2.8). */}
              <CaseReporter report={report} />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-ink-muted uppercase">{t("detail.assignedTo")}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink wrap-break-word">
                  {report.assigned_to || report.assigned_to_user
                    ? getUserNameFromRef(report.assigned_to || report.assigned_to_user)
                    : report.routed_to_role
                      ? t("detail.waitingFor", { role: nameFor(report.routed_to_role) })
                      : t("owner.unassigned")}
                  {isAutoAssigned(report) && (
                    <span className="rounded bg-active px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                      {t("owner.auto")}
                    </span>
                  )}
                </p>
                {report.assigned_at && (
                  <p className="text-xs text-ink-muted">
                    {isAutoAssigned(report)
                      ? t("detail.assignedAuto", { when: formatRelativeTime(report.assigned_at) })
                      : report.assigned_by || report.assigned_by_user
                        ? t("detail.assignedBy", {
                            when: formatRelativeTime(report.assigned_at),
                            name: getUserNameFromRef(report.assigned_by || report.assigned_by_user),
                          })
                        : t("detail.assigned", { when: formatRelativeTime(report.assigned_at) })}
                  </p>
                )}
                {/* Holiday cover (XPAI-151): taken for someone who's away. */}
                {report.assigned_on_behalf_of?.name && (
                  <p className="mt-1 inline-flex items-center rounded bg-info-soft px-1.5 py-0.5 text-xs font-medium text-info-fg">
                    {t("detail.coveringFor", { name: report.assigned_on_behalf_of.name })}
                  </p>
                )}
                {/* Why routing did what it did — unassigned, or sent to the backup
                    owner. With rules_routing the note is in "Why is this case here?". */}
                {report.routing_note && !hasRoutingReason(report) && <p className="text-xs text-ink-muted" dir="auto">{report.routing_note}</p>}
              </div>

              {/* The type that governs this case, linked; for an AI report,
                  with what it asked against that type's questions. */}
              <GoverningType report={report} orgSlug={report?.organization_slug || orgSlug} />

              {/* The legal entity, fixed by the portal address the reporter
                  used (ENTITIES.md §3); read-only. */}
              <CaseEntity report={report} />

            </Card.Content>
            {/* <Card.Footer>
              <Button variant="ghost" fullWidth className="text-danger-fg hover:bg-danger-soft">
                <AlertTriangle className="h-4 w-4 me-2" /> Report Conflict
              </Button>
            </Card.Footer> */}
          </Card>

          {/* Confidentiality tier; report:manage may raise or lower it, never below the report type's (XPAI-155). */}
          <CaseTierCard
            report={report}
            canChange={can(PERM.reportManage)}
            onUpdated={(updated) => (updated?.id ? setReport(updated) : fetchReport())}
          />

          {/* Retaliation concern: the flag, why, and set/clear (XPAI-129). */}
          <RetaliationCard
            report={report}
            canChange={can(PERM.reportManage)}
            onChanged={() => {
              setHistoryBump((n) => n + 1);
              fetchReport();
            }}
            onLeft={() => navigate(staffPath(report?.organization_slug || orgSlug, 'reports'), { replace: true })}
          />

          {/* Related cases, duplicates and retaliation concerns (XPAI-167). */}
          {canSeeHistory && (
            <LinkedCasesCard
              report={report}
              orgSlug={report?.organization_slug || orgSlug}
              canManage={can(PERM.reportManage)}
              onChanged={() => setHistoryBump((n) => n + 1)}
            />
          )}

          {/* Who is kept off this case, and possible conflicts (XPAI-153). */}
          {can(PERM.reportExclude) && (
            <ExclusionsCard
              report={report}
              users={users}
              currentUserId={currentUserId}
              onChanged={() => {
                setHistoryBump((n) => n + 1);
                fetchReport();
              }}
              onLeft={() => navigate(staffPath(report?.organization_slug || orgSlug, 'reports'), { replace: true })}
            />
          )}

          {/* Why is this case here? Which routing rules matched (§7–8). */}
          {hasRoutingReason(report) && <RoutingReason report={report} />}

          <DeadlinesCard report={report} canAcknowledge={can(PERM.reportManage)} onUpdated={(updated, opts) => {
              if (opts?.messaged) reloadAfterMessage();
              else if (updated?.id) setReport(updated);
              else fetchReport();
            }}
          />

          {/* Report to the regulator or not, per trigger (XPAI-158). */}
          <RegulatoryDecisionsCard
            report={report}
            canManage={can(PERM.reportManage)}
            onChanged={() => setHistoryBump((n) => n + 1)}
          />

          {/* Check-ins with the reporter after closing (XPAI-130). */}
          <CheckinsCard report={report} canManage={can(PERM.reportManage)} onChanged={() => setHistoryBump((n) => n + 1)} />

          <RecordsCard
            report={report}
            canHold={can(PERM.reportManage)}
            onUpdated={(updated) => (updated?.id ? setReport(updated) : fetchReport())}
          />

          {/* A test case, or "Mark as test case" for a tenant admin within 24 hours (XPAI-213). */}
          <TestCaseCard report={report} canMark={can(PERM.tenantManage)} onUpdated={fetchReport} />

          {/* What escalation routing did to this case */}
          {hasEscalationRecord(report) && (
            <EscalationRecord report={report} canReadHierarchy={can(PERM.hierarchyRead)} />
          )}

          {/* Where routing sends this case: POST /org-escalation/preview,
              the same decision routing made (XPAI-29). */}
          {can(PERM.hierarchyManage) && (
            <EscalationPreview
              report={report}
              hierarchyPath={staffPath(report?.organization_slug || orgSlug, 'hierarchy')}
            />
          )}

        </div>
      </div>

      <TransferCaseModal
        report={report}
        isOpen={transferring}
        onClose={() => setTransferring(false)}
        onTransferred={() => {
          setTransferring(false);
          toast.success(t("transfer.done"));
          setHistoryBump((n) => n + 1);
          fetchReport();
        }}
      />

      {/* Assignment Modal */}
      {showAssignModal && (
        <div
          ref={assignDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-case-title"
          tabIndex={-1}
          onKeyDown={(e) => e.key === 'Escape' && setShowAssignModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay backdrop-blur-sm"
        >
          <Card className="w-full max-w-md shadow-2xl">
            <Card.Header>
              <Card.Title id="assign-case-title">{t("assign.title")}</Card.Title>
              <Card.Description>{t("assign.description")}</Card.Description>
            </Card.Header>
            <Card.Content className="space-y-4">
              <div className="max-h-60 overflow-y-auto divide-y divide-line-subtle">
                {assigneesLoading && (
                  <div aria-busy="true" aria-label={t("assign.loading")}>
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-center gap-3 p-3">
                        <Skeleton.Circle size="h-10 w-10" />
                        <div className="space-y-1.5">
                          <Skeleton.Text size="sm" className="w-36" />
                          <Skeleton.Text size="xs" className="w-20" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {!assigneesLoading && assignableUsers.length === 0 && (
                  <div className="p-3 text-sm text-ink-muted">
                    {t("assign.none")}
                  </div>
                )}
                {!assigneesLoading && assignableUsers.map((user) => {
                  const blocked = assignBlockFor(user);
                  return (
                  <button
                    key={user.id}
                    onClick={() => handleAssign(user.id)}
                    disabled={Boolean(blocked) || updating}
                    title={blocked || undefined}
                    className="w-full flex items-center justify-between p-3 hover:bg-subtle rounded-lg transition-colors group disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-accent-soft flex items-center justify-center text-accent-fg font-bold">
                        {user.full_name?.charAt(0) ||
                          user.username?.charAt(0)}
                      </div>
                      <div className="text-start">
                        <p className="text-sm font-semibold text-ink group-hover:text-accent-fg transition-colors" dir="auto">
                          {user.full_name || user.username}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {blocked || nameFor(user.role)}
                        </p>
                      </div>
                    </div>
                    {!blocked && <ArrowRight className="h-4 w-4 text-ink-subtle group-hover:text-accent-fg" aria-hidden="true" />}
                  </button>
                  );
                })}
              </div>
            </Card.Content>
            <Card.Footer className="flex justify-end gap-3 bg-subtle p-4">
              <Button variant="ghost" onClick={() => setShowAssignModal(false)}>
                {t("common:actions.cancel")}
              </Button>
            </Card.Footer>
          </Card>
        </div>
      )}
      <RequestInfoModal
        isOpen={requestingInfo}
        onClose={() => setRequestingInfo(false)}
        report={report}
        onSent={reloadAfterMessage}
      />

      {/* Removing the privileged mark shows the note to everyone who reads
          internal notes (XPAI-162), so it's confirmed first. */}
      <Modal
        isOpen={Boolean(privilegeOff)}
        onClose={privilegeBusy ? () => {} : () => setPrivilegeOff(null)}
        title={t("timeline.privilege.removeTitle")}
        size="small"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setPrivilegeOff(null)} disabled={Boolean(privilegeBusy)}>
              {t("common:actions.cancel")}
            </Button>
            <Button variant="danger" onClick={() => setNotePrivilege(privilegeOff, false)} isLoading={Boolean(privilegeBusy)}>
              {t("timeline.privilege.remove")}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">{t("timeline.privilege.removeBody")}</p>
      </Modal>
    </div>
  );
};

export default CaseDetail;
