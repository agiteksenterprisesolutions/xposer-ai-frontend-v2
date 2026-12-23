// src/store/pendingChangesStore.js
//
// The pending change requests (XPAI-212), so a protected settings screen can
// say "Waiting for approval" on the setting a request would change. Approvers
// get every pending request; anyone else gets only their own.
//
// Loaded on demand and refreshed whenever a save is held or a request is
// decided. Before the backend has /change-requests the list is simply empty.
import { create } from 'zustand';
import { changeRequestsAPI } from '../api/changeRequests';

export const usePendingChanges = create((set, get) => ({
  items: [],
  fourEyes: null,
  canApprove: false,
  loaded: false,
  loading: null,

  refresh: async () => {
    const running = get().loading;
    if (running) return running;
    const loading = changeRequestsAPI
      .list({ status: 'pending' })
      .then((data) => {
        set({
          items: Array.isArray(data?.items) ? data.items : [],
          fourEyes: data?.four_eyes ?? null,
          canApprove: Boolean(data?.can_approve),
          loaded: true,
        });
      })
      .catch(() => set({ items: [], loaded: true }))
      .finally(() => set({ loading: null }));
    set({ loading });
    return loading;
  },

  /** Load once; later calls reuse what is there. */
  ensure: () => (get().loaded ? Promise.resolve() : get().refresh()),

  reset: () => set({ items: [], fourEyes: null, canApprove: false, loaded: false, loading: null }),
}));
