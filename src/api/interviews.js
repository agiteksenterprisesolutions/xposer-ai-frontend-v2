// src/api/interviews.js
//
// Interview records on a case and their templates (XPAI-165, docs
// INTERVIEWS.md). Interviews are investigation material: staff only, never
// the reporter or AI agents. Reading needs message:read_internal; recording,
// editing, finalising, addenda and files need report:manage. A finalised
// interview can't change; corrections are addenda.
//
// An interview: { id, report_id, status: draft | final, template: {id, name,
//   sections}, held_at, language, location, attendees: [{name, part}],
//   sections: {key: text}, files: [...], addenda: [{id, text, files,
//   added_at, added_by}], created_*, updated_*, finalised_at, finalised_by }
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };
const itemsOf = (data) => (Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []);
const base = (reportId) => `/reports/${enc(reportId)}/interviews`;

export const ATTENDEE_PARTS = ['interviewer', 'interviewee', 'witness', 'representative', 'interpreter', 'note_taker'];
export const MAX_INTERVIEW_FILES = 10;
export const SECTION_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

export const interviewTemplatesAPI = {
  /** `default` first, then the tenant's own. */
  list: async ({ activeOnly = false } = {}) =>
    itemsOf((await api.get('/interview-templates/', { params: activeOnly ? { active_only: true } : {}, ...quiet })).data),
  create: async (body) => (await api.post('/interview-templates/', body, quiet)).data,
  /** Only what changes; { is_active: false } switches it off. */
  update: async (id, changes) => (await api.put(`/interview-templates/${enc(id)}`, changes, quiet)).data,
};

export const interviewsAPI = {
  list: async (reportId) => itemsOf((await api.get(base(reportId), quiet)).data),
  get: async (reportId, id) => (await api.get(`${base(reportId)}/${enc(id)}`, quiet)).data,
  /** { template_id, held_at, location?, language, attendees, sections } */
  create: async (reportId, body) => (await api.post(base(reportId), body, quiet)).data,
  /** A draft only; `sections` replaces all section texts. */
  update: async (reportId, id, changes) => (await api.put(`${base(reportId)}/${enc(id)}`, changes, quiet)).data,
  finalise: async (reportId, id) => (await api.post(`${base(reportId)}/${enc(id)}/finalise`, {}, quiet)).data,
  addAddendum: async (reportId, id, text) => (await api.post(`${base(reportId)}/${enc(id)}/addenda`, { text }, quiet)).data,
  /** A draft with no files. */
  remove: async (reportId, id) => (await api.delete(`${base(reportId)}/${enc(id)}`, quiet)).data,
  /** On a final interview the files become an addendum. */
  uploadFiles: async (reportId, id, files) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    return (await api.post(`${base(reportId)}/${enc(id)}/files`, form, { headers: { 'Content-Type': 'multipart/form-data' }, ...quiet })).data;
  },
  /** { filename, download_url, expires_in }; logged in the file's custody log. */
  fileUrl: async (reportId, id, key, purpose = 'download') =>
    (await api.get(`${base(reportId)}/${enc(id)}/files/${enc(key)}`, { params: { purpose }, ...quiet })).data,
};
