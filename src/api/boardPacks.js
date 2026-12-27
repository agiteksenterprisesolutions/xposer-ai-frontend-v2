// src/api/boardPacks.js
//
// The quarterly Board and Audit Committee pack (XPAI-177). The numbers are
// taken from live data when a pack is generated and kept as a snapshot
// (refresh takes new ones). Free text (lessons learned, action descriptions)
// starts as candidates; someone other than the person who generated the pack
// approves or rejects each one, and only approved text is printed.
//
// Needs board_pack:manage and report:read_all.
import api from './axios';
import { blobDownload } from '../utils/download';

export const boardPacksAPI = {
  /** `{ items, total }`, newest quarter first. */
  list: async () => {
    const response = await api.get('/board-packs/', { skipErrorToast: true });
    return response.data;
  },

  /** Generate the pack for `quarter` ("2026-Q4"); none means the current quarter. 409 pack_exists. */
  generate: async (quarter = null) => {
    const response = await api.post('/board-packs/', quarter ? { quarter } : {}, { skipErrorToast: true });
    return response.data;
  },

  /** The pack with its `numbers` and text `items`. */
  get: async (id) => {
    const response = await api.get(`/board-packs/${id}`, { skipErrorToast: true });
    return response.data;
  },

  /** New numbers and any new candidate text; decisions already taken are kept. */
  refresh: async (id) => {
    const response = await api.post(`/board-packs/${id}/refresh`, undefined, { skipErrorToast: true });
    return response.data;
  },

  /** Approve as written, or reworded (`text`), optionally with an Arabic wording (`textAr`). */
  approve: async (id, itemId, { text, textAr } = {}) => {
    const body = {};
    if (text != null) body.text = text;
    if (textAr) body.text_ar = textAr;
    const response = await api.post(`/board-packs/${id}/items/${itemId}/approve`, body, { skipErrorToast: true });
    return response.data;
  },

  /** Reject: the text is removed for good. */
  reject: async (id, itemId, reason = '') => {
    const response = await api.post(
      `/board-packs/${id}/items/${itemId}/reject`,
      reason ? { reason } : {},
      { skipErrorToast: true },
    );
    return response.data;
  },

  /** `{ blob, filename }` for the pack as `format` (pdf | xlsx) in `lang` (en | ar). */
  exportPack: async (id, format, lang) => {
    const response = await api.get(`/board-packs/${id}/export`, {
      params: { format, lang },
      responseType: 'blob',
      skipErrorToast: true,
    });
    return blobDownload(response, `board-pack.${format}`);
  },
};
