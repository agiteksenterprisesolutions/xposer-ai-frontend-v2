// Unit tests for the permission helpers (XPAI-49 / XPAI-239).
//
// Access is decided only by permissions[] from GET /users/me, never by the
// role's name: the same permissions under any role name give the same answer.
import { describe, expect, it } from 'vitest';
import { ACCESS, PERM, getPermissions, satisfies, userCan } from '../permissions';
import { STAFF_NAV, getHomePath, hasStaffAccess, staffNavFor } from '../navigation';

const ALL_PERMISSIONS = Object.values(PERM);
const REPORTER_PERMISSIONS = [
  PERM.reportCreate,
  PERM.reportReadOwn,
  PERM.reportTypeRead,
  PERM.messageCreate,
  PERM.messageReadOwn,
  PERM.userReadMe,
];

const user = (role, permissions, extra = {}) => ({
  id: 'u1',
  role,
  organization_slug: 'acme',
  permissions,
  ...extra,
});

describe('satisfies', () => {
  it('allows anything when there is no rule', () => {
    expect(satisfies([], undefined)).toBe(true);
    expect(satisfies([], null)).toBe(true);
  });

  it('is true when the permission is held', () => {
    expect(satisfies([PERM.systemStats], { all: [PERM.systemStats] })).toBe(true);
  });

  it('is false when the permission is missing', () => {
    expect(satisfies([PERM.reportReadOwn], { all: [PERM.systemStats] })).toBe(false);
  });

  it('is false for an empty or missing permission list', () => {
    expect(satisfies([], { all: [PERM.systemStats] })).toBe(false);
    expect(satisfies(undefined, { any: [PERM.systemStats] })).toBe(false);
    expect(satisfies(null, ACCESS.caseReports)).toBe(false);
  });

  it('needs every permission in `all`', () => {
    const rule = { all: [PERM.systemStats, PERM.reportReadAll] };
    expect(satisfies([PERM.systemStats], rule)).toBe(false);
    expect(satisfies([PERM.systemStats, PERM.reportReadAll], rule)).toBe(true);
  });

  it('needs at least one permission in `any`', () => {
    expect(satisfies([PERM.reportReadAssigned], ACCESS.caseReports)).toBe(true);
    expect(satisfies([PERM.reportReadOwn], ACCESS.caseReports)).toBe(false);
  });

  it('refuses when a `none` permission is held', () => {
    expect(satisfies([PERM.hierarchyRead], ACCESS.hierarchy)).toBe(true);
    expect(satisfies([PERM.hierarchyRead, PERM.entityManageOwn], ACCESS.hierarchy)).toBe(false);
  });

  it('`staff` needs something beyond what a reporter holds', () => {
    expect(satisfies(REPORTER_PERMISSIONS, { staff: true })).toBe(false);
    expect(satisfies([...REPORTER_PERMISSIONS, PERM.reportReadAssigned], { staff: true })).toBe(true);
  });

  it('accepts a Set as well as an array', () => {
    expect(satisfies(new Set([PERM.systemStats]), { all: [PERM.systemStats] })).toBe(true);
  });
});

describe('getPermissions and userCan', () => {
  it('reads permissions[] off the user', () => {
    expect(getPermissions(user('x', [PERM.systemStats]))).toEqual([PERM.systemStats]);
  });

  it('treats a user without permissions[] as holding nothing', () => {
    expect(getPermissions(undefined)).toEqual([]);
    expect(getPermissions({ role: 'admin' })).toEqual([]);
    // A role named "admin" with no permissions opens nothing.
    expect(userCan({ role: 'admin' }, ACCESS.analytics)).toBe(false);
  });

  it('decides by permission, whatever the role is called', () => {
    for (const role of ['admin', 'Ethics Lead', 'role-we-have-never-seen', '', null]) {
      expect(userCan(user(role, [PERM.systemStats]), ACCESS.analytics)).toBe(true);
      expect(userCan(user(role, [PERM.reportReadOwn]), ACCESS.analytics)).toBe(false);
    }
  });
});

describe('staff navigation', () => {
  it('shows every page to someone holding every permission (apart from entity-only views)', () => {
    const items = staffNavFor(user('Ethics Lead', ALL_PERMISSIONS));
    const denied = STAFF_NAV.filter((item) => !items.includes(item)).map((item) => item.path);
    // Rules with `none: [entity:manage_own]` hide org-wide pages from an entity admin.
    for (const path of denied) {
      const rule = STAFF_NAV.find((item) => item.path === path).access;
      expect(rule?.none ?? []).toContain(PERM.entityManageOwn);
    }
    expect(items.length).toBeGreaterThan(0);
  });

  it('is the same for the same permissions under different role names', () => {
    const perms = [PERM.reportReadAssigned, PERM.messageReadInternal, PERM.userReadMe];
    const a = staffNavFor(user('officer', perms)).map((i) => i.path);
    const b = staffNavFor(user('Brand New Role', perms)).map((i) => i.path);
    expect(b).toEqual(a);
    expect(a).toContain('reports');
    expect(a).not.toContain('roles');
  });

  it('drops a page when its permission is removed', () => {
    const withVoice = staffNavFor(user('x', [PERM.reportReadAll, PERM.voiceProfileRead])).map((i) => i.path);
    const without = staffNavFor(user('x', [PERM.reportReadAll])).map((i) => i.path);
    expect(withVoice).toContain('voice-profile');
    expect(without).not.toContain('voice-profile');
    expect(without).toContain('reports');
  });

  it('gives a reporter no staff pages', () => {
    expect(hasStaffAccess(user('reporter', REPORTER_PERMISSIONS))).toBe(false);
  });
});

describe('getHomePath', () => {
  it('sends staff to their first staff page', () => {
    expect(getHomePath(user('Custom', [PERM.reportReadAssigned]))).toMatch(/^\/acme\/staff\//);
  });

  it('sends a reporter to the reporter portal', () => {
    expect(getHomePath(user('Custom', REPORTER_PERMISSIONS))).toMatch(/^\/acme\/reporter/);
  });

  it('gives no home to an account with no permissions, so the caller shows "no access" instead of looping', () => {
    expect(getHomePath(user('admin', []))).toBeNull();
    expect(getHomePath(null)).toBeNull();
  });
});
