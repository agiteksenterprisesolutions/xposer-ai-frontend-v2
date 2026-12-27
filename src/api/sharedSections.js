// src/api/sharedSections.js
//
// Shared sections (XPAI-230): a section many report types use, such as
// `sec_reporter`, stored once with versions. Edits go into a draft; publishing
// the draft re-versions every draft and active type that uses it, all or
// nothing. Retired types are never touched, and filed reports stay on the
// version they were filed on.
//
// Anyone with report_type:manage edits drafts and sees the impact; only the
// admin shares, publishes or stops sharing (403 approval_required otherwise).
import api from './axios';

const path = (key, rest = '') => `/shared-sections/${encodeURIComponent(key)}${rest}`;

export const sharedSectionsAPI = {
  /** `{ items, total }`: section_key, title, version, published_at, published_by, has_draft, used_by. */
  list: async ({ quiet = false } = {}) => {
    const response = await api.get('/shared-sections/', { skipErrorToast: quiet });
    return response.data;
  },

  /** Share a section types already have. Version 1 comes from `fromReportTypeId`, else the most recently changed active type. */
  share: async (sectionKey, fromReportTypeId = null) => {
    const body = { section_key: sectionKey };
    if (fromReportTypeId) body.from_report_type_id = fromReportTypeId;
    const response = await api.post('/shared-sections/', body, { skipErrorToast: true });
    return response.data;
  },

  /** `{ section, draft, versions }`: the published section, the draft (null if none) and the version list. */
  get: async (key) => {
    const response = await api.get(path(key), { skipErrorToast: true });
    return response.data;
  },

  /** One published version, with the report types it updated. */
  getVersion: async (key, version) => {
    const response = await api.get(path(key, `/versions/${version}`), { skipErrorToast: true });
    return response.data;
  },

  /** `section`: { title, description, questions, conditional_logic }, the same shape as a report type section. */
  saveDraft: async (key, section) => {
    const response = await api.put(path(key, '/draft'), { section }, { skipErrorToast: true });
    return response.data;
  },

  discardDraft: async (key) => {
    const response = await api.delete(path(key, '/draft'), { skipErrorToast: true });
    return response.data;
  },

  /** `{ count, affected, unchanged, skipped, next_version }`. */
  impact: async (key) => {
    const response = await api.get(path(key, '/impact'), { skipErrorToast: true });
    return response.data;
  },

  /** Refused with 409 impact_changed when the count no longer matches what the admin saw. */
  publish: async (key, expectedCount) => {
    const response = await api.post(path(key, '/publish'), { expected_count: expectedCount }, { skipErrorToast: true });
    return response.data;
  },

  /** Stop sharing: each type keeps its copy and can be edited on its own again. */
  unshare: async (key) => {
    const response = await api.delete(path(key), { skipErrorToast: true });
    return response.data;
  },
};
