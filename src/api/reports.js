import api from './axios';
import { withReportPassword } from './reportPassword';
import i18n from '../i18n';
import { ALL_LANGUAGES } from '../i18n/languages';
import { currentAckHash, currentAiOptOut, useReportAckStore } from '../store/reportAckStore';
import { currentPortalPath, currentTestToken, isTestLinkRefused, usePortalStore } from '../store/portalStore';
import { apiErrorToast } from '../utils/toastGuard';
import { describeError, lockedMessage, reporterLockout } from '../utils/errors';

// Staff-only fields on a report: notes, who holds it, escalation and owner
// routing, and the records hold.
const STAFF_ONLY_REPORT_FIELDS = [
  'routing_note',
  'routed_to_role',
  'owner_role',
  'alternate_owner_role',
  'eligibility_warnings',
  'legal_hold',
  'legal_hold_changed_at',
  'legal_hold_by',
  'legal_hold_reason',
  'legal_hold_lifted_by',
  'legal_hold_lifted_at',
  'legal_hold_lifted_reason',
  'tier_floor',
  'tier_changed_at',
  'internal_notes',
  'assigned_to',
  'assigned_to_name',
  'assigned_by',
  'excluded_user_ids',
  'implicated_member_id',
  'escalated_to_member_id',
  'escalated_reason',
  'coi_bypass_applied',
  'is_test',
  'test_source',
  'test_marked_by',
  'test_marked_at',
  'test_reason',
];

/** A report as a reporter may see it. */
export const toReporterView = (report) => {
  if (!report || typeof report !== 'object') return report;
  const view = { ...report };
  STAFF_ONLY_REPORT_FIELDS.forEach((field) => delete view[field]);
  return view;
};

/** POST /reports/init with the acknowledgement attached. */
/** The interface language as one of the codes the backend records: en, ar, ur, hi, bn, tl, ml. */
export const formLanguage = () => {
  const code = String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().split('-')[0];
  return ALL_LANGUAGES.some((l) => l.code === code) ? code : 'en';
};

const startReport = async ({ customPassword = null, organizationSlug = null } = {}) => {
  const requestData = {};
  if (customPassword) requestData.password = customPassword;
  if (organizationSlug) requestData.organization_slug = organizationSlug;
  const ackHash = currentAckHash(organizationSlug);
  if (ackHash) requestData.ack_content_hash = ackHash;
  // The reporter chose the form without AI (XPAI-143): final for this report.
  if (currentAiOptOut(organizationSlug)) requestData.ai_opt_out = true;
  // The portal address the reporter came in through files the report under
  // that tenant and entity (XPAI-226). 403 portal_mismatch for a signed-in
  // reporter of another tenant; 404 for an unknown address.
  const portalPath = currentPortalPath(organizationSlug);
  if (portalPath) requestData.portal_path = portalPath;
  // Came in through the tenant's test link: the report is a test case (XPAI-213).
  const testToken = currentTestToken(organizationSlug);
  if (testToken) requestData.test_token = testToken;
  try {
    // A stale acknowledgement is answered on the page itself, not by a toast.
    const response = await api.post('/reports/init', requestData, { skipErrorToast: Boolean(ackHash) });
    if (ackHash) useReportAckStore.getState().clear();
    return response.data;
  } catch (error) {
    // A replaced or foreign test link: leave test mode, so the next try is
    // neither refused again nor quietly filed as a real case without notice
    // (the toast says why).
    if (isTestLinkRefused(error)) usePortalStore.getState().clearTest();
    if (isAckOutdated(error)) useReportAckStore.getState().clear();
    // A weak chosen password (XPAI-124) is shown under the password field.
    else if (ackHash && error?.response?.data?.detail?.code !== 'weak_password') apiErrorToast(describeError(error).summary);
    throw error;
  }
};

/** 409 ack_outdated: the "Before you report" page changed since it was read. */
export const isAckOutdated = (error) =>
  error?.response?.status === 409 && error?.response?.data?.detail?.code === 'ack_outdated';

/** The server's sentence for a stale acknowledgement, if it sent one. */
export const ackOutdatedMessage = (error) => {
  const detail = error?.response?.data?.detail;
  return typeof detail?.message === 'string' ? detail.message : null;
};

export const reportsAPI = {
  // ============ Unified Multi-Step Flow (Works for both Anonymous & Authenticated) ============

  initReport: async (passwordData = null, customPassword = null) => {
    const requestData = customPassword ? { password: customPassword } : passwordData;
    const response = await api.post('/reports/init', requestData || {});
    return response.data;
  },

  // Refused with 403 anonymous_not_allowed when an anonymous reporter picks a
  // type that needs sign-in; `quiet` lets the screen show that sentence.
  selectReportType: async (reportNumber, reportTypeId, password = null, organizationSlug = null, { quiet = false } = {}) => {
    const params = new URLSearchParams();
    params.append('report_type_id', reportTypeId);
    if (organizationSlug) params.append('organization_slug', organizationSlug);
    const response = await api.post(`/reports/${reportNumber}/select-type?${params.toString()}`, undefined,
      withReportPassword(password, { skipErrorToast: quiet }));
    return response.data;
  },

  saveStep: async (reportNumber, stepIndex, formData, password = null, organizationSlug = null) => {
    const requestData = { form_data: formData };
    if (password) requestData.password = password;
    if (organizationSlug) requestData.organization_slug = organizationSlug;
    // The form shows a refused step itself: per-field errors under each field
    // (XPAI-97), anything else in its own banner.
    const response = await api.post(`/reports/${reportNumber}/step/${stepIndex}`, requestData, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Anonymity coach (XPAI-132, ANONYMITY_COACH.md): phrases in the reporter's
   * own free text that could identify them, each with a reason. `texts` is
   * { questionName: text } as on screen now. Nothing is stored or logged on
   * the server; the reporter decides whether to edit, and submitting is never
   * blocked. Returns { enabled, reason, warnings: [{ field, kind, kinds,
   * phrase, start, end, reason }] }.
   */
  anonymityCheck: async (reportNumber, { texts, lang = 'en', password = null, anonymityElection = null } = {}) => {
    const body = { texts, lang };
    if (password) body.password = password;
    if (anonymityElection) body.anonymity_election = anonymityElection;
    const response = await api.post(`/reports/${reportNumber}/anonymity-check`, body, { skipErrorToast: true });
    return response.data;
  },

  submitReport: async (reportNumber, payloadOrTitle = null, description = null, password = null, organizationSlug = null) => {
    const requestData = {};
    let requestPassword = password;

    if (
      payloadOrTitle &&
      typeof payloadOrTitle === 'object' &&
      !Array.isArray(payloadOrTitle)
    ) {
      Object.assign(requestData, payloadOrTitle);
      if (description && typeof description === 'string') {
        requestPassword = description;
      }
    } else {
      if (payloadOrTitle !== undefined) requestData.title = payloadOrTitle;
      if (description !== undefined) requestData.description = description;
    }

    if (requestPassword) requestData.password = requestPassword;
    if (organizationSlug) requestData.organization_slug = organizationSlug;
    // The language the form was shown in (XPAI-268, recorded by XPAI-267).
    if (!requestData.language) requestData.language = formLanguage();
    // The form shows a refusal itself, and takes the reporter to the
    // question it names (400 anonymous_election_not_allowed + field).
    const response = await api.post(`/reports/${reportNumber}/submit`, requestData, { skipErrorToast: true });
    return response.data;
  },

  getProgress: async (reportNumber, password = null, organizationSlug = null, { quiet = false } = {}) => {
    const params = new URLSearchParams();
    if (organizationSlug) params.append('organization_slug', organizationSlug);
    const query = params.toString() ? `?${params.toString()}` : '';
    const response = await api.get(`/reports/${reportNumber}/progress${query}`, withReportPassword(password, { skipErrorToast: quiet }));
    return response.data;
  },

  // ============ File Attachments ============

  /**
   * Upload one or more files to a report.
   * @param {string} reportNumber
   * @param {File[]} files - Array of File objects
   * @param {string|null} password - For anonymous users
   * @param {function} onUploadProgress - Optional progress callback (percentComplete) => void
   * @param {string|null} organizationSlug - Organization slug for anonymous multi-tenant flows
   */
  uploadAttachments: async (reportNumber, files, password = null, onUploadProgress = null, organizationSlug = null) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    const params = new URLSearchParams();
    if (organizationSlug) params.append('organization_slug', organizationSlug);
    const query = params.toString() ? `?${params.toString()}` : '';

    const response = await api.post(
      `/reports/${reportNumber}/attachments${query}`,
      formData,
      withReportPassword(password, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: onUploadProgress
          ? (e) => {
            const percent = e.total ? Math.round((e.loaded * 100) / e.total) : 0;
            onUploadProgress(percent);
          }
          : undefined,
      })
    );
    return response.data;
  },

  /**
   * Log a report received outside the portal (XPAI-119, MANUAL_ENTRY.md §2).
   * Needs case:manual_entry. One multipart call: `data` holds the JSON
   * (channel, received_at, report_type_id, entity_code, mode, reporter,
   * answers, title, description, follow_up_code, ai_opt_out) and each scan is
   * a `files` part (at most 10). A refused entry stores nothing. The 201 has
   * `credentials` only when a follow-up code was asked for, and only once.
   */
  logManualReport: async (data, files = [], onUploadProgress = null) => {
    const formData = new FormData();
    formData.append('data', JSON.stringify(data));
    files.forEach((file) => formData.append('files', file));
    const response = await api.post('/reports/manual', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      skipErrorToast: true,
      onUploadProgress: onUploadProgress
        ? (e) => onUploadProgress(e.total ? Math.round((e.loaded * 100) / e.total) : 0)
        : undefined,
    });
    return response.data;
  },

  /**
   * List all attachments for a report.
   */
  getAttachments: async (reportNumber, password = null, organizationSlug = null) => {
    const params = new URLSearchParams();
    if (organizationSlug) params.append('organization_slug', organizationSlug);
    const query = params.toString() ? `?${params.toString()}` : '';
    const response = await api.get(`/reports/${reportNumber}/attachments${query}`, withReportPassword(password));
    return response.data;
  },

  /**
   * Get a presigned download URL for a specific attachment.
   * @param {string} reportNumber
   * @param {string} objectKey - The S3 key from the attachment metadata
   * @param {string|null} password
   */
  /**
   * A short-lived link to one attachment. `purpose` (XPAI-163): 'view' opens
   * it in the browser, 'download' saves it; the custody log records which.
   */
  getAttachmentDownloadUrl: async (reportNumber, objectKey, password = null, organizationSlug = null, { purpose = 'download' } = {}) => {
    const params = new URLSearchParams();
    if (organizationSlug) params.append('organization_slug', organizationSlug);
    if (purpose) params.append('purpose', purpose);
    const query = params.toString() ? `?${params.toString()}` : '';
    // Encode the key to safely include slashes in the URL path
    const encodedKey = encodeURIComponent(objectKey);
    const response = await api.get(
      `/reports/${reportNumber}/attachments/${encodedKey}${query}`,
      withReportPassword(password)
    );
    return response.data;
  },

  /**
   * Evidence locker (XPAI-163), staff who can open the case; 404 otherwise.
   * verify re-hashes the stored file: { result: match | mismatch |
   * no_hash_recorded, … }. custody lists every upload, view, download,
   * delete and verify, oldest first; a reporter shows only as "reporter".
   */
  verifyAttachment: async (reportNumber, objectKey) => {
    const response = await api.post(`/reports/${reportNumber}/attachments/${encodeURIComponent(objectKey)}/verify`, undefined, { skipErrorToast: true });
    return response.data;
  },
  getAttachmentCustody: async (reportNumber, objectKey) => {
    const response = await api.get(`/reports/${reportNumber}/attachments/${encodeURIComponent(objectKey)}/custody`, { skipErrorToast: true });
    const data = response.data;
    return Array.isArray(data) ? data : data?.entries || data?.events || data?.items || [];
  },

  /**
   * Delete an attachment from a report.
   * @param {string} reportNumber
   * @param {string} objectKey - The S3 key from the attachment metadata
   * @param {string|null} password
   */
  deleteAttachment: async (reportNumber, objectKey, password = null, organizationSlug = null) => {
    const params = new URLSearchParams();
    if (organizationSlug) params.append('organization_slug', organizationSlug);
    const query = params.toString() ? `?${params.toString()}` : '';
    const encodedKey = encodeURIComponent(objectKey);
    const response = await api.delete(
      `/reports/${reportNumber}/attachments/${encodedKey}${query}`,
      withReportPassword(password)
    );
    return response.data;
  },

  /**
   * The "Before you report" page (XPAI-114), public. Render whatever sections
   * come back, in order; `content_hash` is what the reporter acknowledges.
   * `portalPath` ("acme/insurance") is the same address sent on /reports/init:
   * it picks that entity's jurisdiction pack for `ai.pack_notice` (XPAI-85).
   */
  getBeforeYouReport: async (organizationSlug, portalPath = null) => {
    const response = await api.get(
      `/organizations/by-slug/${encodeURIComponent(organizationSlug)}/before-you-report`,
      { skipErrorToast: true, params: portalPath ? { portal_path: portalPath } : undefined },
    );
    return response.data;
  },

  // ============ Simplified Helper Methods ============

  // Both starts send the "Before you report" acknowledgement (XPAI-114) when
  // the reporter has given one. A used hash is cleared, so the next report
  // asks again; a 409 ack_outdated clears it too and is left to the screen
  // (isAckOutdated), which shows the page again.
  startAuthenticatedReport: async (organizationSlug = null) =>
    startReport({ organizationSlug }),

  startAnonymousReport: async (customPassword = null, organizationSlug = null) =>
    startReport({ customPassword, organizationSlug }),

  // ============ Public Endpoints ============

  createReport: async (data) => {
    const response = await api.post('/reports/', data);
    return response.data;
  },

  // The backend still returns the whole serialized report here, including
  // the internal case notes and the investigator's identity. An anonymous
  // reporter must never receive those, so they are dropped before the
  // response reaches any screen.
  /** `quiet` where the screen shows the refusal itself (wrong password, 429 locked). */
  trackReport: async (data, { quiet = false } = {}) => {
    const response = await api.post('/reports/track', data, { skipErrorToast: quiet });
    return toReporterView(response.data);
  },

  // ============ Authenticated User Endpoints ============

  getAllReports: async (params = {}) => {
    const response = await api.get('/reports/', { params });
    return response.data;
  },

  getMyReports: async () => {
    const response = await api.get('/reports/my-reports');
    return response.data;
  },

  // `quiet` for screens that show the reason themselves — a case the user may
  // not open is a plain 404, rendered as "Case not found".
  getReport: async (id, { quiet = false } = {}) => {
    const response = await api.get(`/reports/${id}`, { skipErrorToast: quiet });
    return response.data;
  },

  /**
   * What has happened to a case, oldest first, for the staff timeline
   * (XPAI-155): `{items: [{type, at, actor: {id, name} | null, summary,
   * details}]}`. Needs message:read_internal; 404 otherwise. Always quiet:
   * the timeline still shows messages without it.
   */
  getCaseHistory: async (id) => {
    const response = await api.get(`/reports/${id}/history`, { skipErrorToast: true });
    return Array.isArray(response.data?.items) ? response.data.items : [];
  },

  // Refusals (400 not cleared / excluded / the reporter, 403, 409 disposed)
  // come back worded for the screen; pass `quiet` and show them there.
  updateReport: async (id, data, { quiet = false } = {}) => {
    const response = await api.put(`/reports/${id}`, data, { skipErrorToast: quiet });
    return response.data;
  },

  /**
   * Raise or lower a case's confidentiality tier (report:manage). `reason`
   * is required, 3–500 characters. Returns the case plus `tier_change:
   * { changed, reassigned }`. 422 `below_tier_floor` (detail.floor), 403
   * `not_cleared`, 404 not found or not yours.
   */
  changeTier: async (id, { tier, reason }) => {
    const response = await api.put(`/reports/${id}/tier`, { tier, reason }, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Regulatory triggers on a case and the decision on each (XPAI-158). GET:
   * staff who can open the case: { decisions: [{ code, label: {en, ar},
   * regulator_name, source, due_at, status: pending | report | not_report,
   * overdue, reason, external_reference, decided_by, decided_at, history }],
   * pending, can_decide, available_triggers, options }.
   *
   * decide (report:regulatory_decision): { decision, reason 3–2000,
   * external_reference? ≤200 }; a correction keeps the earlier one in
   * history. 404 trigger_not_on_case; 409 decision_changed, disposed.
   * addTrigger (report:manage): one of available_triggers. 422
   * no_jurisdiction_pack, unknown_trigger; 409 already_flagged, disposed.
   * Both return the same shape as GET. Nothing is ever sent to a regulator.
   */
  getRegulatoryDecisions: async (id) => (await api.get(`/reports/${id}/regulatory-decisions`, { skipErrorToast: true })).data,
  decideRegulatory: async (id, code, { decision, reason, externalReference }) =>
    (
      await api.post(
        `/reports/${id}/regulatory-decisions/${encodeURIComponent(code)}`,
        { decision, reason, ...(externalReference ? { external_reference: externalReference } : {}) },
        { skipErrorToast: true },
      )
    ).data,
  addRegulatoryTrigger: async (id, code) =>
    (await api.post(`/reports/${id}/regulatory-flags`, { code }, { skipErrorToast: true })).data,

  /**
   * Move a filed case to another entity, or to/from tenant level (XPAI-160),
   * report:transfer_entity. `entityCode` null = tenant level.
   *
   * preview changes nothing and returns { from, to, jurisdiction: { before,
   * after }, deadlines: [{ clock, met, before, after, changed }], retention:
   * { before, after: { years, forever, retain_until } }, tier: { before,
   * after, floor }, flags_added, regulatory_decisions_added, owner: { before,
   * after, kept, outcome, routing_note } }. transfer (reason 3–500) returns
   * the same with what happened. 422 unknown_entity; 409 same_entity,
   * not_submitted, case_disposed; 403 people_only.
   */
  previewTransfer: async (id, entityCode) => {
    const response = await api.post(`/reports/${id}/transfer/preview`, { entity_code: entityCode || null }, { skipErrorToast: true });
    return response.data;
  },
  transfer: async (id, { entityCode, reason }) => {
    const response = await api.post(`/reports/${id}/transfer`, { entity_code: entityCode || null, reason }, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Flag or clear a retaliation concern (XPAI-129), report:manage: { flagged,
   * reason (3–1000), earlier_reference? }. Flagging raises the case to
   * restricted, keeps the reporter's whole management chain off it and
   * routes it again. Returns a summary, not the case: { retaliation,
   * confidentiality_tier, assigned, routing_outcome, caller_excluded } — the
   * caller may be in that chain and lose the case with this call. 409
   * already_flagged / not_flagged.
   */
  /**
   * Check-ins with the reporter after closing (XPAI-130), staff only:
   * { checkins: [{ n, months, status, due_at, reminded_at, sent_at, sent_by,
   * replied_at, skipped_at, cancelled_at }], stopped: { by, at, reason } | null,
   * schedule_months, default_message: { language, content } }. status:
   * scheduled | due | sent | replied | skipped | cancelled.
   */
  /**
   * Findings and outcome (XPAI-166), staff only: { outcome, actions,
   * feedback, feedback_template, close_check: { can_close, missing,
   * messages }, options }. Every write below returns the same shape.
   */
  getOutcome: async (id) => (await api.get(`/reports/${id}/outcome`, { skipErrorToast: true })).data,
  /** Replaces the whole outcome; report:manage. 409 case_closed / disposed. */
  setOutcome: async (id, body) => (await api.put(`/reports/${id}/outcome`, body, { skipErrorToast: true })).data,
  /** { type, description (3–2000), owner?, due_at?, status? }; allowed after closing. */
  addAction: async (id, body) => (await api.post(`/reports/${id}/actions`, body, { skipErrorToast: true })).data,
  /** Only the fields sent change; owner and due_at may be cleared with null. */
  updateAction: async (id, actionId, body) => (await api.put(`/reports/${id}/actions/${actionId}`, body, { skipErrorToast: true })).data,
  removeAction: async (id, actionId) => (await api.delete(`/reports/${id}/actions/${actionId}`, { skipErrorToast: true })).data,
  /** Feedback to the reporter's mailbox; without content the template goes. 409 outcome_required; 502 message_failed. */
  sendFeedback: async (id, content = null) =>
    (await api.post(`/reports/${id}/feedback/send`, content ? { content } : {}, { skipErrorToast: true })).data,
  /** The reporter can't be reached (reason 3–500); counts as the feedback record. */
  feedbackUnreachable: async (id, reason) => (await api.post(`/reports/${id}/feedback/unreachable`, { reason }, { skipErrorToast: true })).data,
  /** Outcomes for reporting, totals only: by_outcome, by_root_cause, actions_by_type/status, feedback { sent, unreachable }. */
  getOutcomeStats: async () => (await api.get('/reports/stats/outcomes', { skipErrorToast: true })).data,
  /**
   * Programme effectiveness KPIs for a quarter (XPAI-180): `quarter`
   * "2026-Q4"; without `entity_code` the tenant figures and a row per
   * entity, with it that entity. Includes the previous quarter for trends.
   * Small numbers hidden as in XPAI-178. Anyone who reads cases; only cases
   * they can open count.
   */
  getKpis: async ({ quarter, entityCode } = {}) =>
    (await api.get('/reports/stats/kpis', {
      params: { ...(quarter ? { quarter } : {}), ...(entityCode ? { entity_code: entityCode } : {}) },
      skipErrorToast: true,
    })).data,

  getCheckins: async (id) => {
    const response = await api.get(`/reports/${id}/check-ins`, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Send check-in `n` to the reporter's mailbox now, report:manage. Without
   * `content` the default message goes. 409 checkin_not_open / disposed;
   * 502 message_failed (stays open). Returns the same shape as getCheckins.
   */
  sendCheckin: async (id, n, content = null) => {
    const response = await api.post(`/reports/${id}/check-ins/${n}/send`, content ? { content } : {}, { skipErrorToast: true });
    return response.data;
  },

  /** Stop the remaining check-ins (reason 3–500), report:manage. 409 checkins_already_stopped. */
  stopCheckins: async (id, reason) => {
    const response = await api.post(`/reports/${id}/check-ins/stop`, { reason }, { skipErrorToast: true });
    return response.data;
  },

  /** Due, unsent check-ins on cases the caller can open: [{ report_id, report_number, n, months, due_at, assigned_to_me }]. */
  getCheckinsDue: async () => {
    const response = await api.get('/reports/check-ins/due', { skipErrorToast: true });
    return response.data;
  },

  setRetaliation: async (id, { flagged, reason, earlierReference }) => {
    const body = { flagged, reason, ...(flagged && earlierReference ? { earlier_reference: earlierReference } : {}) };
    const response = await api.put(`/reports/${id}/retaliation`, body, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Who is kept off a case (XPAI-153), report:exclude: { manual: [{ user_id,
   * name, reason, excluded_by, excluded_at }], automatic: [{ user_id, name,
   * reason: subject | possible_subject | direct_report, of_member_id }],
   * possible_conflicts: [{ user_id, name, … }], oversight_gap }.
   *
   * exclude: reason 3–500, required. The person loses the case on their next
   * request and is never told; an excluded assignee is replaced. Returns the
   * same shape plus `reassigned`, `assigned_to`. 404 user_not_found, 400
   * exclude_reporter, 409 already_excluded.
   *
   * lift: reason required (sent as the DELETE body). 404 not_excluded;
   * `still_excluded: true` when the case is also about them.
   */
  getExclusions: async (id) => (await api.get(`/reports/${id}/exclusions`, { skipErrorToast: true })).data,
  // Who can be picked in "Person to exclude": every active staff account,
  // searchable, with the refusal the save would give (XPAI-153).
  getExclusionCandidates: async (id, { q, limit } = {}) =>
    (await api.get(`/reports/${id}/exclusions/candidates`, { params: { q, limit }, skipErrorToast: true })).data,
  exclude: async (id, { userId, reason }) =>
    (await api.post(`/reports/${id}/exclusions`, { user_id: userId, reason }, { skipErrorToast: true })).data,
  liftExclusion: async (id, { userId, reason }) =>
    (await api.delete(`/reports/${id}/exclusions/${encodeURIComponent(userId)}`, { data: { reason }, skipErrorToast: true })).data,

  /**
   * Linked cases (XPAI-167). list: message:read_internal; both directions,
   * newest first: [{ id, type, direction: 'outgoing' | 'incoming', label,
   * case: { id, report_number, title, status }, reason, source, created_by:
   * { id, name }, created_at }]. A link to a case the caller can't open is
   * left out entirely.
   *
   * add / remove: report:manage and access to both cases. `to` is the other
   * case's id or report number; `type` related | duplicate_of |
   * retaliation_of, read "this case is a duplicate of / retaliation for
   * `to`". 422 self_link; 409 link_exists, already_duplicate,
   * duplicate_of_duplicate, has_duplicates; 404 the other case. remove
   * returns the remaining links.
   */
  listLinks: async (id) => {
    const response = await api.get(`/reports/${id}/links`, { skipErrorToast: true });
    return Array.isArray(response.data) ? response.data : response.data?.items || [];
  },
  addLink: async (id, { to, type, reason }) => {
    const body = { to_report_id: to, type, ...(reason ? { reason } : {}) };
    const response = await api.post(`/reports/${id}/links`, body, { skipErrorToast: true });
    return response.data;
  },
  /**
   * Suggested related and duplicate cases (XPAI-135): report:manage. Only
   * cases the caller can open are ever sent, at most 20, duplicates first.
   * Each: { case: { id, report_number, title, status, created_at }, label:
   * possible_duplicate | related, reasons: [...] }. Nothing is linked
   * automatically; linking is addLink. dismiss hides one for this case for good.
   */
  listSuggestions: async (id) => {
    const response = await api.get(`/reports/${id}/suggestions`, { skipErrorToast: true });
    const data = response.data;
    return Array.isArray(data) ? data : data?.suggestions || data?.items || [];
  },
  dismissSuggestion: async (id, otherId) => {
    const response = await api.post(`/reports/${id}/suggestions/${encodeURIComponent(otherId)}/dismiss`, undefined, { skipErrorToast: true });
    return response.data;
  },
  removeLink: async (id, linkId) => {
    const response = await api.delete(`/reports/${id}/links/${encodeURIComponent(linkId)}`, { skipErrorToast: true });
    return Array.isArray(response.data) ? response.data : response.data?.items || null;
  },

  /**
   * Mark a case as a test case (XPAI-213): tenant:manage, within 24 hours of
   * submission, final. `reason` 3–500 characters. 409 test_window_closed,
   * already_test.
   */
  markTest: async (id, reason) => {
    const response = await api.post(`/reports/${id}/mark-test`, { reason }, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Closed cases due for a retention decision (XPAI-203), retention:review,
   * oldest retention date first: [{ id, report_number, entity_code,
   * closed_at, retain_until, days_past_retention, retention_years, pack_code,
   * pack_minimum_years, flagged_at, previous_decisions: [{ action, reason,
   * by: { id, name }, at, retain_until, previous_retain_until }] }].
   *
   * Closed cases past their retention date kept only by a legal hold, oldest
   * date first (report:manage; only cases the caller can open): [{ id,
   * report_number, entity_code, closed_at, retain_until, days_past_retention,
   * hold_set_by {id, name} | null, hold_set_at, hold_reason }].
   */
  retentionDue: async () => {
    const response = await api.get('/reports/retention/due', { skipErrorToast: true });
    return Array.isArray(response.data) ? response.data : response.data?.items || [];
  },

  /**
   * A reviewer's decision on a case due for retention review (XPAI-203),
   * retention:review: { action: delete | anonymise | extend, reason (3–2000),
   * retain_until (ISO, future; extend only) }. 409 legal_hold,
   * not_due_for_review, disposed, decision_changed; 422
   * retain_until_required, retain_until_in_past; 503 disposal_failed
   * (nothing changed).
   */
  retentionDecision: async (id, { action, reason, retainUntil }) => {
    const body = { action, reason, ...(action === 'extend' ? { retain_until: retainUntil } : {}) };
    const response = await api.post(`/reports/${id}/retention/decision`, body, { skipErrorToast: true });
    return response.data;
  },

  retentionHeld: async () => {
    const response = await api.get('/reports/retention/held', { skipErrorToast: true });
    return Array.isArray(response.data) ? response.data : [];
  },

  /**
   * Closed, not yet disposed cases by retention state, per entity
   * (report:manage): { as_of, entities: [{ entity_code, due, held, waiting,
   * kept_forever }], totals }. entity_code null = tenant level, listed last.
   */
  retentionSummary: async () => {
    const response = await api.get('/reports/retention/summary', { skipErrorToast: true });
    return response.data;
  },

  /**
   * Records that the reporter was acknowledged (by letter or phone — the first
   * message to them counts on its own). Returns the full case plus
   * `acknowledgement_recorded`, false when it already had been.
   */
  /**
   * Who this case can be assigned to (XPAI-34): every active staff account,
   * searchable with `q`, each checked as PUT /reports/{id} would check it.
   * `{items: [{id, username, full_name, email, role, role_name, open_cases,
   * is_current_assignee, can_assign, code, message}], total, assignable}`.
   * 403 `assign_not_allowed` without case-wide reach.
   */
  getAssignees: async (id, { q, limit } = {}) =>
    (await api.get(`/reports/${id}/assignees`, { params: { q, limit }, skipErrorToast: true })).data,

  acknowledgeReport: async (id, { sendMessage = false } = {}) => {
    // XPAI-211: send_message also sends the acknowledgement template.
    const response = await api.post(`/reports/${id}/acknowledge`, sendMessage ? { send_message: true } : {}, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Ask the reporter for more information (XPAI-211), report:manage. Leave
   * `content` out to send the request_information template; `reply_by`
   * (YYYY-MM-DD) fills its {{due_date}}. Counts as acknowledging the case.
   * Returns { sent, language, template }. Errors: 409 case_closed / disposed,
   * 502 message_failed.
   */
  requestInformation: async (id, { content, replyBy } = {}) => {
    const body = {};
    if (content) body.content = content;
    if (replyBy) body.reply_by = replyBy;
    const response = await api.post(`/reports/${id}/request-information`, body, { skipErrorToast: true });
    return response.data;
  },

  deleteReport: async (id) => {
    const response = await api.delete(`/reports/${id}`);
    return response.data;
  },

  // ============ Dashboard & Analytics ============

  /**
   * Open cases right now, grouped (XPAI-175): { total_open, query, by_status,
   * by_tier, by_category, by_entity, by_channel, by_sla_risk, by_age }; each
   * item { key, label, count, query } where `query` lists exactly its cases
   * on GET /reports. Params: entity_code, report_type_id, start_date,
   * end_date, mine.
   */
  getOperationalStats: async (params = {}) => {
    const response = await api.get('/reports/stats/operational', { params, skipErrorToast: true });
    return response.data;
  },

  getDashboardStats: async () => {
    const response = await api.get('/reports/stats/dashboard');
    return response.data;
  },

  getDetailedStats: async (params = {}) => {
    const response = await api.get('/reports/stats/detailed', { params });
    return response.data;
  },

  exportReports: async (params = {}) => {
    const response = await api.get('/reports/export', { params, responseType: 'blob' });
    return response.data;
  },

  /**
   * Assign or acknowledge many cases (XPAI-220), report:manage; assigning
   * also needs report:read_all (403 assign_not_allowed). 1–100 case ids or
   * report numbers. Each case succeeds or fails on its own: { bulk_action_id,
   * action, succeeded: [{ id, report_number }], failed: [{ id, report_number,
   * code, message }] }.
   */
  /**
   * What a bulk acknowledgement would send (XPAI-220 §1a), report:manage.
   * Sends and records nothing. `{ items: [{ id, report_number, language,
   * content, template }], skipped: [{ id, report_number, code, message }] }`:
   * `content` is exactly what that reporter would get.
   */
  acknowledgePreview: async (caseIds) => {
    const response = await api.post('/reports/bulk/acknowledge-preview', { case_ids: caseIds }, { skipErrorToast: true });
    return response.data;
  },

  bulkAction: async ({ action, caseIds, assigneeId = null }) => {
    const body = { action, case_ids: caseIds, ...(action === 'assign' ? { assignee_id: assigneeId } : {}) };
    const response = await api.post('/reports/bulk', body, { skipErrorToast: true });
    return response.data;
  },

  getReportType: async (reportTypeId) => {
    const response = await api.get(`/report-types/${reportTypeId}`);
    return response.data;
  },

  /**
   * The backend requires `password` here — this endpoint authenticates by the
   * report's own credentials and has no account path. Signed-in reporters are
   * served from `/reports/my-reports` instead (see TrackReport). The guard
   * below only keeps an empty string off the wire, which would be a wrong
   * password rather than an absent one.
   */
  validateCredentials: async (reportNumber, password = null) => {
    try {
      const body = { report_number: reportNumber };
      if (password) body.password = password;
      // The caller shows the refusal inline, so no toast as well.
      const response = await api.post('/reports/track', body, { skipErrorToast: true });
      return { valid: true, report: toReporterView(response.data) };
    } catch (error) {
      // 429 locked: too many wrong passwords; even the right one is refused for now.
      const lockout = reporterLockout(error);
      if (lockout) return { valid: false, locked: true, retryAfter: lockout.retryAfter, error: lockedMessage(lockout.retryAfter) };
      return { valid: false, error: (typeof error.response?.data?.detail === 'string' ? error.response.data.detail : i18n.t('errors.invalidCredentials', { ns: 'common' })) };
    }
  },

  resumeReport: async (reportNumber, password) => {
    const trackResponse = await api.post('/reports/track', { report_number: reportNumber, password });
    const progressResponse = await api.get(`/reports/${reportNumber}/progress`, withReportPassword(password));
    return { report: toReporterView(trackResponse.data), progress: progressResponse.data };
  },
};
