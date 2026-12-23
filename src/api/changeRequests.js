// src/api/changeRequests.js
//
// Four-eyes approval on protected settings (XPAI-212, docs FOUR_EYES.md).
// A protected save answers 202 `approval_required` and is held as a change
// request; a second person with `config:approve` approves (which applies it)
// or rejects it. The requester can withdraw it, never approve it.
//
//   GET  /change-requests/?status=   → { items, total, four_eyes, can_approve }
//   GET  /change-requests/{id}       → one request (`current` while pending)
//   POST /change-requests/{id}/approve | reject {reason} | withdraw
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };

export const CHANGE_REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn', 'expired', 'failed'];

export const changeRequestsAPI = {
  list: async ({ status } = {}) =>
    (await api.get('/change-requests/', { params: status ? { status } : {}, ...quiet })).data,
  get: async (id) => (await api.get(`/change-requests/${enc(id)}`, quiet)).data,
  approve: async (id) => (await api.post(`/change-requests/${enc(id)}/approve`, null, quiet)).data,
  reject: async (id, reason) =>
    (await api.post(`/change-requests/${enc(id)}/reject`, reason ? { reason } : {}, quiet)).data,
  withdraw: async (id) => (await api.post(`/change-requests/${enc(id)}/withdraw`, null, quiet)).data,
};

export default changeRequestsAPI;
