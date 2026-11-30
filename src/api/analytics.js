// src/api/analytics.js
import api from './axios';

export const analyticsAPI = {
  // Get comprehensive analytics
  getAnalytics: async (params = {}) => {
    const response = await api.get('/analytics/', { params });
    return response.data;
  },

  // Get reports by time period
  getReportsOverTime: async (period = 'month') => {
    const response = await api.get('/analytics/reports-over-time', {
      params: { period }
    });
    return response.data;
  },

  // Get reports by type
  getReportsByType: async () => {
    const response = await api.get('/analytics/reports-by-type');
    return response.data;
  },

  // Get reports by status
  getReportsByStatus: async () => {
    const response = await api.get('/analytics/reports-by-status');
    return response.data;
  },

  // Get reports by priority
  getReportsByPriority: async () => {
    const response = await api.get('/analytics/reports-by-priority');
    return response.data;
  },

  // Get reports by assignee
  getReportsByAssignee: async () => {
    const response = await api.get('/analytics/reports-by-assignee');
    return response.data;
  },

  // Get resolution time statistics
  getResolutionTimeStats: async () => {
    const response = await api.get('/analytics/resolution-time');
    return response.data;
  },

  // Get activity timeline
  getActivityTimeline: async (params = {}) => {
    const response = await api.get('/analytics/activity-timeline', { params });
    return response.data;
  },

  // Get system usage statistics
  getSystemUsage: async (params = {}) => {
    const response = await api.get('/analytics/system-usage', { params });
    return response.data;
  },

  // Export analytics data
  exportAnalytics: async (params = {}) => {
    const response = await api.get('/analytics/export', {
      params,
      responseType: 'blob'
    });
    return response.data;
  }
};