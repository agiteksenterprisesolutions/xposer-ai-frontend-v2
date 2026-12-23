// src/api/messageTemplates.js
//
// The messages the platform sends reporters (XPAI-211, docs
// MESSAGE_TEMPLATES.md), in English and Arabic. The tenant admin
// (tenant:manage) edits the tenant's and every entity's; an entity admin only
// their own entity's. Text in use: the entity's own, else the tenant's, else
// the platform default. Leave `entityCode` out for the tenant's templates.
//
// An item: { kind, label, text: {en, ar}, source: entity | tenant | default,
//   version, inherited, own_version, updated_at, updated_by }
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };
const scope = (entityCode) => (entityCode ? { params: { entity_code: entityCode } } : {});

export const TEMPLATE_KINDS = ['acknowledgement', 'request_information', 'feedback', 'closure', 'checkin'];
export const TEMPLATE_MAX_LENGTH = 4000;

export const messageTemplatesAPI = {
  /** { entity_code, placeholders: ['{{case_ref}}', …], items: [...] } */
  list: async (entityCode) => (await api.get('/message-templates/', { ...scope(entityCode), ...quiet })).data,
  save: async (kind, text, entityCode) =>
    (await api.put(`/message-templates/${enc(kind)}`, { text }, { ...scope(entityCode), ...quiet })).data,
  /** Drop this level's own text so it inherits again (404 nothing_to_reset). */
  reset: async (kind, entityCode) => (await api.delete(`/message-templates/${enc(kind)}`, { ...scope(entityCode), ...quiet })).data,
  /** [{ version, action: saved | reset, text, at, by: {id, name} }], newest first. */
  versions: async (kind, entityCode) => {
    const data = (await api.get(`/message-templates/${enc(kind)}/versions`, { ...scope(entityCode), ...quiet })).data;
    return Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
  },
  /** { en, ar } filled with sample values; leave `text` out for the text in use. */
  preview: async (kind, text, entityCode) =>
    (await api.post(`/message-templates/${enc(kind)}/preview`, text ? { text } : {}, { ...scope(entityCode), ...quiet })).data,
};

export default messageTemplatesAPI;
