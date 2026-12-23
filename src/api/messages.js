// src/api/messages.js
import api from './axios';
import { withReportPassword } from './reportPassword';
import { toast } from 'react-toastify';

export const messagesAPI = {
  // Send message (compliance team)
  // `quiet`: a staff member without access to the case gets a 404, which the
  // case page shows as "Case not found" rather than a toast.
  sendMessage: async (data, { quiet = false } = {}) => {
    const response = await api.post('/messages/', data, { skipErrorToast: quiet });
    return response.data;
  },

  // Mark an internal note legally privileged, or remove the mark (XPAI-162).
  // Only note:privileged holders; returns the note.
  setPrivilege: async (reportNumber, messageId, isPrivileged) => {
    const response = await api.put(
      `/messages/report/${encodeURIComponent(reportNumber)}/notes/${encodeURIComponent(messageId)}/privilege`,
      { is_privileged: isPrivileged },
      { skipErrorToast: true },
    );
    return response.data;
  },

  // Send message from reporter
  sendReporterMessage: async (data) => {
    // Backend uses unified POST /messages/ for both staff and reporters
    const response = await api.post('/messages/', {
      report_number: data.report_number,
      content: data.content,
      is_internal: false,
      // Signed-in reporters send no password at all; an empty string is not
      // the same thing as "authenticate me by my session".
      password: data.password || null,
    });
    toast.success('Message sent successfully!');
    return response.data;
  },

  // Get report messages (unified endpoint)
  getReportMessages: async (reportNumber, includeInternal = false, password = null, { quiet = false } = {}) => {
    const params = {};
    if (includeInternal) params.include_internal = includeInternal;

    const response = await api.get(`/messages/report/${reportNumber}`, withReportPassword(password, { params, skipErrorToast: quiet }));
    return response.data;
  },

  // Get reporter messages (alias for getReportMessages for clarity)
  getReporterMessages: async (reportNumber, password = null) => {
    return messagesAPI.getReportMessages(reportNumber, false, password);
  },

  // Get my messages (for compliance team dashboard)
  getMyMessages: async (params = {}) => {
    const response = await api.get('/messages/my-messages', { params });
    return response.data;
  },

  // Get unread message count
  getUnreadCount: async () => {
    const response = await api.get('/messages/unread-count');
    return response.data;
  },

  // Mark message as read
  markAsRead: async (messageId) => {
    const response = await api.post(`/messages/${messageId}/read`);
    return response.data;
  },

  // Mark all messages as read
  markAllAsRead: async () => {
    const response = await api.post('/messages/mark-all-read');
    return response.data;
  },

  // Delete message
  deleteMessage: async (messageId) => {
    const response = await api.delete(`/messages/${messageId}`);
    toast.success('Message deleted successfully!');
    return response.data;
  },

  // Add attachment to message (if implemented)
  addAttachment: async (messageId, formData) => {
    const response = await api.post(`/messages/${messageId}/attachments`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      }
    });
    return response.data;
  },

  // Get message attachments (if implemented)
  getAttachments: async (messageId) => {
    const response = await api.get(`/messages/${messageId}/attachments`);
    return response.data;
  }
};