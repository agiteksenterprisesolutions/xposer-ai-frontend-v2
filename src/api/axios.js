// src/api/axios.js
import axios from 'axios';
import { useAuthStore } from '../store/authStore';
import { apiErrorToast } from '../utils/toastGuard';
import i18n from '../i18n';

const te = (key) => i18n.t(`errors.${key}`, { ns: 'common' });
import { normaliseError } from '../utils/errors';
import { SET_PASSWORD_PATH } from '../utils/passwordPolicy';
import { toast } from 'react-toastify';
import { ApprovalRequiredError, isApprovalResponse } from '../utils/approval';

const API_URL = import.meta.env.VITE_API_URL || 'https://demo.agiteks.com/wbbe';

// Endpoints whose failures are displayed inline by the sign-in forms.
const SIGN_IN_ENDPOINTS = ['/auth/login', '/auth/firebase/login', '/auth/register', '/auth/reporter/login'];

// Endpoints where a 401 is about the *report's* credentials, not the user's
// session. Looking up someone's report number with the wrong password must not
// sign the person out of their account — which is exactly what happened when a
// signed-in reporter mistyped a password on the tracking form.
const REPORT_CREDENTIAL_ENDPOINTS = ['/reports/track'];

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // The interface language, so the API can answer in it once it supports
    // translated messages. It does not change what data is returned.
    config.headers['Accept-Language'] = i18n.resolvedLanguage || 'en';
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// One failure shows one error toast: these go through apiErrorToast, which
// lets a screen's own, more specific message replace a generic one here and
// drops a screen's restatement of a message the server already wrote (see
// utils/toastGuard).
//
// A request can opt out of the toasts below with `{ skipErrorToast: true }` in
// its config — for screens that render the structured problems inline (a
// role's permission errors, a bulk import's bad rows), where a toast would only
// repeat the summary above them.
//
// Response interceptor for error handling
api.interceptors.response.use(
  (response) => {
    // Four-eyes (XPAI-212): a protected settings save answers 202 and is held
    // as a change request, not applied. Reject it so no screen shows the new
    // value as saved; the screen puts the old value back. One toast says why,
    // and the pending list is refreshed so the "Waiting for approval" notice
    // appears on the setting.
    if (isApprovalResponse(response)) {
      toast.info(i18n.t('approval.sent', { ns: 'common' }), { toastId: 'approval-required' });
      import('../store/pendingChangesStore').then(({ usePendingChanges }) => usePendingChanges.getState().refresh());
      return Promise.reject(new ApprovalRequiredError(response));
    }
    return response;
  },
  (error) => {
    if (error.response) {
      const { status, data } = error.response;
      const authHeader = error.config?.headers?.Authorization || error.config?.headers?.authorization;
      const hasAuthContext = Boolean(authHeader || useAuthStore.getState().token);
      // Sign-in attempts render the backend's message inline on the form, and
      // those messages are written for end users ("No account exists for this
      // email…"). A toast here would either duplicate them or, worse, replace
      // them with something generic.
      const isSignInAttempt = SIGN_IN_ENDPOINTS.some((path) => error.config?.url?.includes(path));
      const isReportCredentialCheck = REPORT_CREDENTIAL_ENDPOINTS.some((path) =>
        error.config?.url?.includes(path),
      );
      const quiet = isSignInAttempt || Boolean(error.config?.skipErrorToast);
      // Every shape — the 400 {message, problems}, the 422 list, the 403/409
      // string — read one way. Attached so callers need not re-parse it.
      error.normalised = normaliseError(data);

      // Handle specific error cases
      switch (status) {
        case 401:
          if (hasAuthContext && !isSignInAttempt && !isReportCredentialCheck) {
            useAuthStore.getState().logout();
            if (!window.location.pathname.includes('/login')) {
              apiErrorToast(te('sessionExpired'));
              window.location.href = '/login';
            }
          }
          break;
        case 403:
          // The account is still on its default password. Not an access
          // problem — send the person to set one, and say nothing else.
          if (data?.detail?.code === 'password_change_required') {
            useAuthStore.getState().markPasswordChangeRequired();
            if (!window.location.pathname.startsWith(SET_PASSWORD_PATH)) window.location.assign(SET_PASSWORD_PATH);
            break;
          }
          // Roles and permissions are staff-only: a reporter page that asked
          // is a page that shouldn't have — say nothing, the entry point hides.
          if (!quiet && data?.detail?.code !== 'staff_only') {
            // Prefer the backend's wording — 403 also covers "This account has
            // been disabled" and expired organisation subscriptions, which the
            // generic permission message would hide.
            const code = data?.detail?.code;
            if (typeof data?.detail === 'string') apiErrorToast(data.detail);
            else if (code === 'admin_only') apiErrorToast(te('adminOnly'));
            else if (code === 'cannot_view_user') apiErrorToast(te('cannotViewUser'));
            // cannot_change_own, reporters_only and the rest carry a sentence for the reader.
            else if (typeof data?.detail?.message === 'string') apiErrorToast(data.detail.message);
            else apiErrorToast(te('forbidden'), { generic: true });
          }
          // Permissions resolve per request on the server, so a 403 usually
          // means ours are stale — a role was edited since we last asked.
          // Refetch so the UI stops offering what the server now refuses.
          if (hasAuthContext && !error.config?.url?.includes('/users/me')) {
            useAuthStore.getState().refreshUser();
          }
          break;
        case 429:
          if (!quiet) {
            // A report locked after too many wrong passwords (XPAI-124).
            if (data?.detail?.code === 'locked') apiErrorToast(error.normalised.summary);
            else if (typeof data?.detail === 'string') apiErrorToast(data.detail);
            else apiErrorToast(te('tooManyRequests'), { generic: true });
          }
          break;
        case 404:
          if (!quiet) apiErrorToast(te('notFound'), { generic: true });
          break;
        case 422:
          // Validation errors handled by forms
          break;
        case 500:
          if (!quiet) apiErrorToast(te('server'), { generic: true });
          break;
        default:
          // 400 business rules, 409 guards, 502 upstream failures, … — the
          // normalised summary is always a string, where `detail` may be an
          // object that would crash the toast.
          if (quiet) break;
          if (data?.detail || data?.message) apiErrorToast(error.normalised.summary);
      }
    } else if (axios.isCancel(error)) {
      // Cancelled on purpose (a superseded search, a page left mid-load).
    } else if (error.request) {
      // Several requests failing together collapse into this one toast.
      apiErrorToast(te('network'), { generic: true });
    } else {
      console.error('Error:', error.message);
    }

    return Promise.reject(error);
  }
);

export default api;
