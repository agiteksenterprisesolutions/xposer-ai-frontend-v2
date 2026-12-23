// src/api/slaHistory.js
//
// Historical SLA report (XPAI-176, docs SLA_HISTORY.md): per category and
// entity, cases received in a period and how each deadline (acknowledge,
// triage) went. A null count is hidden (below `suppressed_below`). The tenant
// admin can freeze an ended period as the official record.
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };

/** A period: { quarter } or { start, end } (YYYY-MM-DD, end day included). */
const periodParams = ({ quarter, start, end } = {}) => (quarter ? { quarter } : start && end ? { start, end } : {});

export const slaHistoryAPI = {
  get: async (period) => (await api.get('/reports/stats/sla-history', { params: periodParams(period), ...quiet })).data,
  freeze: async (period) => (await api.post('/reports/stats/sla-history/freeze', periodParams(period), quiet)).data,
  /** Frozen reports, newest period first (report:read_all). */
  frozen: async () => {
    const data = (await api.get('/reports/stats/sla-history/frozen', quiet)).data;
    return Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
  },
  frozenOne: async (id) => (await api.get(`/reports/stats/sla-history/frozen/${enc(id)}`, quiet)).data,
};

export default slaHistoryAPI;
