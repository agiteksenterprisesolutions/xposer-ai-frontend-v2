// src/api/users.js
import api from './axios';
import { toast } from 'react-toastify';
import { blobDownload } from '../utils/download';
import { forgetMembers } from './orgHierarchy';

export const usersAPI = {
  // Get all users
  getAllUsers: async (params = {}) => {
    try {
      const response = await api.get('/users/', { params });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Create user
  createUser: async (data) => {
    try {
      const response = await api.post('/users/', data);
      toast.success('User created successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Get user by ID
  getUser: async (id) => {
    try {
      const response = await api.get(`/users/${id}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Update user
  updateUser: async (id, data) => {
    try {
      const response = await api.put(`/users/${id}`, data);
      toast.success('User updated successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  /**
   * Your own profile. An admin may send `full_name`, `email` and
   * `auth_provider` for themselves; anyone else gets 403 cannot_change_own
   * (`fields` names what was refused). A password is a 400 — use POST
   * /users/change-password. Quiet: the account page shows refusals.
   */
  updateMe: async (id, changes) => {
    const response = await api.put(`/users/${id}`, changes, { skipErrorToast: true });
    return response.data;
  },

  /**
   * The roles whose users the caller can see — their own role plus their
   * role's `viewable_roles` (admins: every role), never `admin` for anyone
   * else: `[{ code, name, level_code, level_title, level_rank, is_staff_role }]`.
   * Any signed-in user. For the users screen's role filter and labels.
   */
  visibleRoles: async () => {
    const response = await api.get('/users/visible-roles', { skipErrorToast: true });
    return response.data;
  },

  // Change a user's sign-in method — a PUT with just `auth_provider` (the
  // endpoint has no PATCH). Switching to 'password' requires a new password in
  // the same call; switching to an SSO provider removes the stored password and
  // needs an email on the account.
  updateAuthProvider: async (id, data) => {
    try {
      const response = await api.put(`/users/${id}`, data);
      toast.success('Sign-in method updated successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Give a user another role (a role code from GET /org-roles/, or 'reporter').
  // Needs user:update plus user:manage_roles. Errors are left to the caller,
  // which shows the backend's sentence next to the picker.
  // A role that `requires_entity` (the fixed entity_admin) also takes the
  // entity they run: { role: 'entity_admin', entity_code }. Moving an entity
  // admin to another entity sends the new entity_code; any other role drops
  // it. 422 entity_required, 400 unknown_entity (ENTITY_ADMIN.md §1).
  changeRole: async (id, role, entityCode = null) => {
    const body = { role };
    if (entityCode) body.entity_code = entityCode;
    const response = await api.put(`/users/${id}`, body, { skipErrorToast: true });
    // The linked directory entry follows the account's role, so cached
    // directory lookups are out of date now.
    forgetMembers();
    return response.data;
  },

  // Change password
  changePassword: async (id, data) => {
    try {
      const response = await api.post(`/users/${id}/change-password`, data);
      toast.success('Password changed successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Delete user (deactivate)
  deleteUser: async (id) => {
    try {
      const response = await api.delete(`/users/${id}`);
      toast.success('User deactivated successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Activate user
  activateUser: async (id) => {
    try {
      const response = await api.post(`/users/${id}/activate`);
      toast.success('User activated successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Get user activity logs (if implemented)
  getUserActivity: async (userId, params = {}) => {
    try {
      const response = await api.get(`/users/${userId}/activity`, { params });
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Get user statistics
  getUserStats: async () => {
    try {
      const response = await api.get('/users/stats');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Admin endpoints
  createSuperAdmin: async () => {
    try {
      const response = await api.post('/admin/create-super-admin');
      toast.success('Super admin created successfully!');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Update password by admin
  updatePasswordByAdmin: async (id, data) => {
    try {
      const response = await api.post(`/users/${id}/reset-password`, data, {
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        withCredentials: true
      });
      // The new password reaches the person only by email; say so plainly
      // when it didn't go.
      if (response.data?.email_sent === false) {
        toast.warning('Password reset, but the email with it was not delivered — they still can’t sign in.');
      } else {
        toast.success('Password reset and sent to the user.');
      }
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  getAdminStats: async () => {
    try {
      const response = await api.get('/admin/stats');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  /**
   * Link an account to its directory entry (org_hierarchy_members.external_id),
   * or unlink it with "". The link is what report:read_subordinates resolves
   * from: an unlinked holder sees only their own caseload.
   */
  linkDirectoryEntry: async (id, hierarchyMemberId) => {
    const response = await api.put(`/users/${id}`, { hierarchy_member_id: hierarchyMemberId ?? '' }, { skipErrorToast: true });
    return response.data;
  },

  /**
   * Add one person: a directory entry, and a login when `create_login` is
   * true (then `role` is required). Replaces POST /users, which can create an
   * account with no directory entry. The account starts on the default
   * password and must change it at first sign-in.
   */
  createPerson: async (person) => {
    const response = await api.post('/users/person', person, { skipErrorToast: true });
    return response.data;
  },

  /** The blank people workbook, with a four-person example that imports as is. */
  downloadImportTemplate: async () => {
    // The template changes with the backend (columns come and go): never
    // let a browser or proxy hand back a cached copy.
    const response = await api.get('/users/import/template', {
      responseType: 'blob',
      params: { _: Date.now() },
    });
    return blobDownload(response, 'users_import_template.xlsx');
  },

  /**
   * One row → a login account, a directory entry and the link between them.
   * All-or-nothing; `dryRun` validates and stops. Problems come back together,
   * each with `sheet, row, column, value, code, message`.
   */
  importUsers: async (file, { dryRun = false } = {}) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post('/users/import', formData, {
      params: { dry_run: dryRun },
      headers: { 'Content-Type': 'multipart/form-data' },
      skipErrorToast: true,
    });
    return response.data;
  },

  // Get system logs (if implemented)
  getSystemLogs: async (params = {}) => {
    try {
      const response = await api.get('/admin/logs', { params });
      return response.data;
    } catch (error) {
      throw error;
    }
  }
};