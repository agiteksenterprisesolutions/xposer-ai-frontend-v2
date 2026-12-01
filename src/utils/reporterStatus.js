// src/utils/reporterStatus.js
//
// The words a reporter sees for their case's status (XPAI-54 / XPAI-257).
// The backend sends `status_label` (Draft, Received, Under review, Resolved,
// Closed) in English only, so the label is translated here from `status`,
// with `status_label` as the fallback for a status we don't know yet.
import i18n from '../i18n';

/** The statuses a reporter's case can be in. */
export const REPORTER_STATUSES = ['draft', 'pending', 'in_progress', 'resolved', 'closed'];

/** "Received" for `pending`, in the interface language. */
export const reporterStatusLabel = (status, statusLabel = null) =>
  status
    ? i18n.t(`common:reporterStatus.${status}`, { defaultValue: statusLabel || status.replace(/_/g, ' ') })
    : statusLabel || '';
