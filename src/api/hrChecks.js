// src/api/hrChecks.js
//
// HR detriment checks and protective measures (XPAI-131, docs HR_CHECKS.md).
// Everything needs hr:detriment, except the counts, which the tenant admin
// may also read. HR never sees what was reported: only the case number,
// entity, closing date and check-in dates.
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };
const itemsOf = (data) => (Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []);

export const HR_ITEMS = ['pay', 'promotion', 'appraisal', 'dismissal_discipline'];
export const HR_STATUSES = ['no_concern', 'concern', 'not_applicable'];

export const hrChecksAPI = {
  /** Checks whose check-in date has passed and that aren't completed, oldest first. */
  due: async () => itemsOf((await api.get('/hr-checks/due', quiet)).data),
  /** { report_id, report_number, entity_code, closed_at, checklists: [...], measures: [...] } */
  getCase: async (reportId) => (await api.get(`/hr-checks/cases/${enc(reportId)}`, quiet)).data,
  /** items: { pay: {status, note?}, promotion, appraisal, dismissal_discipline }. Locked once saved. */
  complete: async (reportId, checkin, items) =>
    (await api.post(`/hr-checks/cases/${enc(reportId)}/checklists/${enc(checkin)}`, items, quiet)).data,
  addMeasure: async (reportId, body) => (await api.post(`/hr-checks/cases/${enc(reportId)}/measures`, body, quiet)).data,
  /** Only what changes: owner, end_date, note, or { ended: true }. */
  updateMeasure: async (reportId, measureId, changes) =>
    (await api.put(`/hr-checks/cases/${enc(reportId)}/measures/${enc(measureId)}`, changes, quiet)).data,
  /** Counts per entity for a quarter ("2026-Q4"); null counts are hidden (below suppressed_below). */
  stats: async (quarter) => (await api.get('/hr-checks/stats', { params: quarter ? { quarter } : {}, ...quiet })).data,
};

export default hrChecksAPI;
