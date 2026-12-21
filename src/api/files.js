// src/api/files.js
import api from './axios';
import { withReportPassword } from './reportPassword';
import { toast } from 'react-toastify';

export const filesAPI = {
  /**
   * Upload file attachment to a report
   * POST /reports/{report_number}/attachments
   */
  uploadReportAttachment: async (reportNumber, formData, password = null) => {
    try {
      const response = await api.post(
        `/reports/${reportNumber}/attachments`,
        formData,
        {
          headers: {
            'Content-Type': 'multipart/form-data',
            ...withReportPassword(password).headers,
          },
        }
      );
      return response.data;
    } catch (error) {
      console.error('Upload error:', error);
      throw error;
    }
  },

  /**
   * Get all attachments for a report
   * GET /reports/{report_number}/attachments
   */
  getReportAttachments: async (reportNumber, password = null) => {
    try {
      const response = await api.get(
        `/reports/${reportNumber}/attachments`,
        withReportPassword(password)
      );
      return response.data;
    } catch (error) {
      console.error('Get attachments error:', error);
      throw error;
    }
  },

  /**
   * Get download URL for a specific attachment
   * GET /reports/{report_number}/attachments/{key}
   */
  getDownloadUrl: async (reportNumber, attachmentKey, password = null) => {
    try {
      const encodedKey = encodeURIComponent(attachmentKey);
      const response = await api.get(
        `/reports/${reportNumber}/attachments/${encodedKey}`,
        withReportPassword(password)
      );
      return response.data;
    } catch (error) {
      console.error('Get download URL error:', error);
      throw error;
    }
  },

  /**
   * Delete an attachment
   * DELETE /reports/{report_number}/attachments/{key}
   */
  deleteReportAttachment: async (reportNumber, attachmentKey, password = null) => {
    try {
      const encodedKey = encodeURIComponent(attachmentKey);
      const response = await api.delete(
        `/reports/${reportNumber}/attachments/${encodedKey}`,
        withReportPassword(password)
      );
      toast.success('File deleted successfully!');
      return response.data;
    } catch (error) {
      console.error('Delete error:', error);
      throw error;
    }
  },

  // Legacy methods (keep for backwards compatibility if needed)
  uploadFile: async (formData) => {
    const response = await api.post('/files/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      }
    });
    return response.data;
  },

  getFile: async (fileId) => {
    const response = await api.get(`/files/${fileId}`);
    return response.data;
  },

  downloadFile: async (fileId) => {
    const response = await api.get(`/files/${fileId}/download`, {
      responseType: 'blob'
    });
    return response.data;
  },

  deleteFile: async (fileId) => {
    const response = await api.delete(`/files/${fileId}`);
    toast.success('File deleted successfully!');
    return response.data;
  },

  getReportFiles: async (reportId) => {
    const response = await api.get(`/files/report/${reportId}`);
    return response.data;
  },

  uploadReportFile: async (reportId, formData) => {
    const response = await api.post(`/files/report/${reportId}/upload`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      }
    });
    return response.data;
  }
};