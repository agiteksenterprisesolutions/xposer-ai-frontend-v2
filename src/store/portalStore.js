// src/store/portalStore.js
//
// Which reporter portal address this tab came in through (XPAI-226): the
// tenant ("acme") or one of its legal entities ("acme/insurance"). The
// address decides a report's entity, for good, so the path is sent as
// `portal_path` on POST /reports/init (api/reports.js).
//
// Kept in sessionStorage: it survives a reload mid-report (otherwise the
// report would quietly drop to tenant level) but not the tab. It holds only
// the public address, nothing about the reporter.
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export const usePortalStore = create(
  persist(
    (set) => ({
      tenant: null,
      entity: null,
      testToken: null,
      /**
       * Arrived at a portal address; `entity` null for the tenant's own page.
       * `testToken` from a ?test= link; without one, a token kept from an
       * earlier page of the same tenant stays.
       */
      enter: (tenant, entity = null, testToken = null) =>
        set((s) => ({
          tenant,
          entity: entity || null,
          testToken: testToken || (s.tenant === tenant ? s.testToken : null),
        })),
      /** Leave test mode (the reporter chose to, or the link was refused). */
      clearTest: () => set({ testToken: null }),
    }),
    {
      name: 'xposer-portal',
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);

/** "acme" or "acme/insurance". */
export const portalPathOf = ({ tenant, entity }) => (tenant ? (entity ? `${tenant}/${entity}` : tenant) : null);

/**
 * The portal_path for a report started under `orgSlug`: the address this tab
 * came in through when it belongs to that tenant, else the tenant's own.
 */
export const currentPortalPath = (orgSlug = null) => {
  const state = usePortalStore.getState();
  if (state.tenant && (!orgSlug || state.tenant === orgSlug)) return portalPathOf(state);
  return orgSlug || null;
};

/** The test link token for a report started under `orgSlug`, if any. */
export const currentTestToken = (orgSlug = null) => {
  const { tenant, testToken } = usePortalStore.getState();
  if (!testToken || !tenant || (orgSlug && tenant !== orgSlug)) return null;
  return testToken;
};

/** 422 invalid_test_link / test_link_mismatch from POST /reports/init. */
export const isTestLinkRefused = (error) =>
  error?.response?.status === 422 &&
  ['invalid_test_link', 'test_link_mismatch'].includes(error?.response?.data?.detail?.code);
