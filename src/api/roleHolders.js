// src/api/roleHolders.js
//
// Dated role history and holiday cover (XPAI-151, docs ROLE_HOLDERS.md).
//
// A holding: { user_id, user_name, role, valid_from, valid_to (null while
//   held), started_by, ended_by }
// A cover: { id, user, delegate, starts_at, ends_at, reason,
//   status: scheduled | active | ended | cancelled, cases_moved, created_at,
//   created_by, ended_at, ended_by }
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };
const itemsOf = (data) => (Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []);

export const roleHoldersAPI = {
  /** The roles a person has held, oldest first. Tenant admin. */
  ofUser: async (userId) => itemsOf((await api.get(`/role-holders/users/${enc(userId)}`, quiet)).data),
  /** Who held the role at `at` (ISO time; now when left out). Tenant admin. */
  ofRole: async (roleCode, at) =>
    itemsOf((await api.get(`/role-holders/roles/${enc(roleCode)}`, { params: at ? { at } : {}, ...quiet })).data),
};

export const delegationsAPI = {
  /** scope: mine (where you're away or covering) | all (admin). */
  list: async ({ scope = 'mine', includePast = false } = {}) =>
    itemsOf((await api.get('/delegations/', { params: { scope, include_past: includePast }, ...quiet })).data),
  /** { delegate_id, starts_at, ends_at, reason?, user_id? }; no user_id = yourself. */
  create: async (body) => (await api.post('/delegations/', body, quiet)).data,
  /** Cancel scheduled cover, or end running cover now. */
  cancel: async (id) => (await api.post(`/delegations/${enc(id)}/cancel`, {}, quiet)).data,
};
