// src/api/tasks.js
//
// Investigation tasks on a case (XPAI-162, docs TASKS_AND_NOTES.md). Tasks are
// investigation material: they need case:investigate (the receiving unit gets
// 403 investigation_only); adding and changing also need report:manage.
// There is no delete: a task is cancelled, and a done or cancelled task can
// only be reopened.
//
// A task: { id, report_id, report_number, title, description, owner {id, name},
//   due_at, status: open | in_progress | done | cancelled, overdue,
//   created_at, created_by, updated_at, updated_by, completed_at, cancelled_at }
import api from './axios';

const enc = encodeURIComponent;
const quiet = { skipErrorToast: true };
const itemsOf = (data) => (Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []);

export const TASK_STATUSES = ['open', 'in_progress', 'done', 'cancelled'];
export const isFinished = (task) => task?.status === 'done' || task?.status === 'cancelled';

export const tasksAPI = {
  list: async (reportId) => itemsOf((await api.get(`/reports/${enc(reportId)}/tasks`, quiet)).data),
  add: async (reportId, body) => (await api.post(`/reports/${enc(reportId)}/tasks`, body, quiet)).data,
  /** Only the fields that change: title, description, owner_id, due_at, status. */
  update: async (reportId, taskId, changes) =>
    (await api.put(`/reports/${enc(reportId)}/tasks/${enc(taskId)}`, changes, quiet)).data,
  mine: async ({ includeFinished = false } = {}) =>
    itemsOf((await api.get('/tasks/mine', { params: { include_finished: includeFinished }, ...quiet })).data),
};

export default tasksAPI;
