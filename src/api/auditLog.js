// src/api/auditLog.js
//
// The organization's audit log (XPAI-152, AUDIT_LOG.md): who did what, and
// when. tenant:manage only; read-only. Newest first.
//
//   GET /audit-log/?event=&report_number=&actor_id=&q=&start=&end=&page=&page_size=
//   → { items: [{ id, event, at, actor: { type, id, name, role }, report_id,
//       report_number, details }], total, page, page_size, pages, events }
//
// `events` lists the event codes this admin can see (for the filter). Events
// about cases the admin can't open are left out without a trace, and a
// reporter is always shown as "Reporter". 422 invalid_period when the end date
// is before the start.
import api from './axios';

export const auditLogAPI = {
  list: async ({ event, reportNumber, actorId, q, start, end, page = 1, pageSize = 50 } = {}) => {
    const params = { page, page_size: pageSize };
    if (event) params.event = event;
    if (reportNumber) params.report_number = reportNumber;
    if (actorId) params.actor_id = actorId;
    if (q) params.q = q;
    if (start) params.start = start;
    if (end) params.end = end;
    const response = await api.get('/audit-log/', { params, skipErrorToast: true });
    return response.data;
  },
};
