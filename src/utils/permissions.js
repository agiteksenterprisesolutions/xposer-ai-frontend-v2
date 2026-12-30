// src/utils/permissions.js
//
// The one source of truth for what a signed-in user may see.
//
// Roles are organization-defined in v2: an organization can rename, re-permission
// or invent roles, so a role code says nothing reliable about what its holder can
// do. Every access decision in the UI branches on a permission from
// GET /users/me → permissions[] instead. The server resolves those per request
// from the organization's own role document, so they are never in the token and
// never stale on the server side — only our cached copy can be.
//
// Hiding something here is a courtesy, not a control: every endpoint enforces the
// same permission server-side, so a stale tab still gets a 403.
import i18n from '../i18n';

/** The permissions an organization can assign. The catalog endpoint is the full list. */
export const PERM = {
  // Reports
  reportCreate: 'report:create',
  reportReadOwn: 'report:read_own',
  reportReadAll: 'report:read_all',
  reportReadAssigned: 'report:read_assigned',
  // Their own reports plus everyone at or below them in the reporting tree,
  // resolved through the account's linked directory entry. Unlinked, it falls
  // back to their own caseload — never to the whole organization.
  reportReadSubordinates: 'report:read_subordinates',
  reportUpdateAll: 'report:update_all',
  reportManage: 'report:manage',
  // Keep a named person off one case (XPAI-153); admin by default.
  reportExclude: 'report:exclude',
  // Log a report received by post, in person, by phone or from a partner
  // hotline (XPAI-119). Needs no case-read permission.
  caseManualEntry: 'case:manual_entry',
  // Generate the quarterly Board and Audit Committee pack and approve its
  // free text (XPAI-177). Admin by default; grantable (e.g. Head of Compliance).
  boardPackManage: 'board_pack:manage',
  // Decide what happens to closed cases whose retention has ended (XPAI-203):
  // delete, anonymise or extend. Admin by default; grantable (e.g. a DPO).
  retentionReview: 'retention:review',
  // Move a filed case to another legal entity, or to/from tenant level
  // (XPAI-160). Admin by default; grantable.
  reportTransferEntity: 'report:transfer_entity',
  // Record whether a case is reported to the regulator (XPAI-158).
  reportRegulatoryDecision: 'report:regulatory_decision',
  // Clearance for a case's confidentiality level, on top of access to it.
  reportReadConfidential: 'report:read_confidential',
  reportReadRestricted: 'report:read_restricted',
  // Answers marked sensitive in clear; every unmasked view is logged.
  reportReadSensitive: 'report:read_sensitive',

  // Messages
  messageCreate: 'message:create',
  messageReadOwn: 'message:read_own',
  messageReadInternal: 'message:read_internal',

  // Users
  userReadMe: 'user:read_me',
  userReadAll: 'user:read_all',
  userCreate: 'user:create',
  userUpdate: 'user:update',
  userDelete: 'user:delete',
  userManageRoles: 'user:manage_roles',
  userResetPassword: 'user:reset_password',

  // Report types
  reportTypeRead: 'report_type:read',
  reportTypeManage: 'report_type:manage',

  // Organization
  organizationRead: 'organization:read',

  // Reporting hierarchy
  hierarchyRead: 'org_hierarchy:read',
  hierarchyManage: 'org_hierarchy:manage',

  // AI agents
  agentRead: 'agent:read',
  agentManage: 'agent:manage',
  agentKbRead: 'agent:kb_read',
  agentSummaryRead: 'agent:summary_read',

  // Voice profile
  voiceProfileRead: 'voice_profile:read',
  voiceProfileManage: 'voice_profile:manage',

  // Legal entities (the companies a tenant is made of)
  entityRead: 'entity:read',
  entityManage: 'entity:manage',
  // Reporter portal addresses, branding and QR posters (XPAI-226/227).
  portalManage: 'portal:manage',
  // The tenant's defaults every legal entity inherits (XPAI-222).
  tenantManage: 'tenant:manage',
  // Approve other people's changes to protected settings (four-eyes, XPAI-212).
  configApprove: 'config:approve',
  // Receiving unit vs investigators (XPAI-156): case:investigate opens the
  // investigation material; case:intake marks the receiving unit.
  caseInvestigate: 'case:investigate',
  caseIntake: 'case:intake',
  // Write and read legally privileged notes (XPAI-162).
  notePrivileged: 'note:privileged',
  // HR detriment checks and protective measures (XPAI-131). No role has it by
  // default; an admin can tick it on a role without holding it.
  hrDetriment: 'hr:detriment',
  // The entity admin's own entity: its branding, posters and settings
  // (XPAI-232). Only the fixed entity_admin role can hold it.
  entityManageOwn: 'entity:manage_own',
  // Routing rules: where cases go and their flags (XPAI-106). Admin only.
  routingManage: 'routing:manage',
  // Company sign-in connections for named reporters (XPAI-108). Admin only.
  ssoManage: 'sso:manage',

  // Roles
  roleManage: 'role:manage',

  // System
  systemStats: 'system:stats',
};

/**
 * One line per permission, for the roles editor. The catalog endpoint supplies
 * which permissions exist, how they group and what each requires; this only
 * says what ticking one lets a person do. A permission missing here still
 * renders, under its code.
 */
const PERMISSION_INFO_EN = {
  'report:create': 'Submit reports',
  'report:read_own': 'See their own reports',
  'report:read_all': 'See all cases',
  'report:read_assigned': 'See cases assigned to them',
  'report:read_subordinates': "See their team's cases",
  'report:update_all': 'Edit any case',
  'report:manage': 'Manage cases (status, assignment)',
  'report:read_confidential': 'Open confidential cases',
  'report:read_restricted': 'Open restricted cases',
  'report:read_sensitive': 'See sensitive answers unmasked',
  'report:exclude': 'Exclude people from a case',
  'retention:review': 'Review cases due for deletion',
  'report:transfer_entity': 'Move a case to another entity',
  'report:regulatory_decision': 'Decide whether a case is reported to the regulator',
  'message:create': 'Send messages',
  'message:read_own': 'Read messages on their cases',
  'message:read_internal': 'Read internal notes',
  'user:read_me': 'See their own account',
  'user:read_all': 'See all users',
  'user:create': 'Create users',
  'user:update': 'Edit users',
  'user:delete': 'Deactivate users',
  'user:manage_roles': 'Assign roles to users',
  'user:reset_password': "Reset users' passwords",
  'report_type:read': 'See report types',
  'report_type:manage': 'Manage report types',
  'organization:read': 'See organization details',
  'org_hierarchy:read': 'See the reporting hierarchy',
  'org_hierarchy:manage': 'Manage the reporting hierarchy',
  'agent:read': 'See AI agent settings and runs',
  'agent:manage': 'Configure AI agents',
  'agent:kb_read': 'Read the policy knowledge base',
  'agent:summary_read': 'Read AI evidence summaries',
  'voice_profile:read': 'See the voice profile',
  'voice_profile:manage': 'Edit the voice profile',
  'entity:read': 'See legal entities',
  'entity:manage': 'Manage legal entities',
  'role:manage': 'Manage roles',
  'system:stats': 'See organization statistics',
  'portal:manage': 'Manage the reporter portal',
  'routing:manage': 'Manage routing rules',
  'sso:manage': 'Manage reporter sign-in',
  'tenant:manage': 'Manage tenant settings',
  'config:approve': "Approve other people's changes to protected settings",
  'case:investigate': 'Investigate cases (evidence, interviews, findings)',
  'case:intake': 'Receiving unit (receives and triages new reports)',
  'case:manual_entry': 'Log reports received outside the portal',
  'board_pack:manage': 'Generate the Board pack and approve its free text',
  'note:privileged': 'Write and read legally privileged notes',
  'hr:detriment': 'Do HR detriment checks and keep the protective-measures register',
};

/** A line under a permission whose label alone doesn't say what it changes. */
const PERMISSION_HINTS_EN = {
  'report:read_confidential': 'Cases marked Confidential are hidden without this.',
  'report:read_restricted': 'Cases marked Restricted are hidden without this.',
  'report:read_sensitive':
    'Without this, answers marked PII, special category, financial or government ID show as ••••. Every unmasked view is logged.',
};

// The permission code as a translation key: `report:read_own` →
// `perm.report.read_own` in the `people` namespace (':' is i18next's
// namespace separator, so it can't stay in the key).
const permKey = (permission, kind) => `${kind}.${permission.replace(':', '.')}`;

// Same shape as before (code → text), but each value is a getter, so it
// reads in the current interface language whenever it's looked up.
const translatedTable = (english, kind) => {
  const table = {};
  for (const [code, text] of Object.entries(english)) {
    Object.defineProperty(table, code, {
      enumerable: true,
      get: () => i18n.t(permKey(code, kind), { ns: 'people', defaultValue: text }),
    });
  }
  return Object.freeze(table);
};

/** Permission code → what ticking it lets a person do, in the interface language. */
export const PERMISSION_INFO = translatedTable(PERMISSION_INFO_EN, 'perm');

/** Permission code → an explanatory line, in the interface language. */
export const PERMISSION_HINTS = translatedTable(PERMISSION_HINTS_EN, 'permHint');

/**
 * Ticks or unticks one permission. Ticking *Open restricted cases* ticks *Open
 * confidential cases* too — the server refuses one without the other.
 */
export const togglePermissionIn = (current, permission) => {
  const next = new Set(current);
  if (next.has(permission)) next.delete(permission);
  else {
    next.add(permission);
    if (permission === 'report:read_restricted') next.add('report:read_confidential');
  }
  return next;
};

// Permission code → the catalog's `label` (GET /org-roles/permissions). The
// catalog is English, so it is used only when the interface is; other
// languages read our translation of the same name.
const catalogLabels = new Map();

/** Remembers each permission's label from a permission catalog response. */
export const rememberCatalogLabels = (catalog) => {
  // The admin-only block (XPAI-18) is listed outside `groups`.
  const groups = [...(catalog?.groups || []), ...(catalog?.admin_only ? [catalog.admin_only] : [])];
  for (const group of groups) {
    for (const entry of group.permissions || []) {
      if (entry?.permission && entry.label) catalogLabels.set(entry.permission, entry.label);
    }
  }
};

/**
 * The words people see for a permission — "Submit reports", never
 * "report:create". Codes stay internal; one the table doesn't know yet is
 * turned into plain words rather than shown raw.
 */
export const permissionLabel = (permission) => {
  if (!permission) return '';
  // In English, the catalog's own name, so the form and the server's
  // messages match even after the backend renames a permission.
  const fromCatalog = catalogLabels.get(permission);
  if (fromCatalog && (i18n.resolvedLanguage || i18n.language || 'en').startsWith('en')) return fromCatalog;
  if (PERMISSION_INFO[permission]) return PERMISSION_INFO[permission];
  const text = permission.replace(/[:_]/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Several permissions in a sentence: “See all cases” or “See cases assigned to them”. */
export const permissionLabels = (permissions = [], joiner) => {
  const sep = joiner ?? i18n.t('permJoin.or', { ns: 'people' });
  return permissions
    .map((permission) => i18n.t('permJoin.quoted', { ns: 'people', label: permissionLabel(permission) }))
    .join(sep);
};

/**
 * Access rules for the areas of the app. A rule is `{ all: [...] }`,
 * `{ any: [...] }`, or both — every permission in `all` and at least one in
 * `any`. Routes and the sidebar share these so a nav item can never point at a
 * page its holder would be turned away from.
 */
// Everything the reporter identity holds. A staff session holds something
// beyond these — note admin holds every permission, report:create included,
// so "has a reporter permission" would not tell staff apart.
const REPORTER_IDENTITY = new Set([
  PERM.reportCreate,
  PERM.reportReadOwn,
  PERM.reportTypeRead,
  PERM.messageCreate,
  PERM.messageReadOwn,
  PERM.userReadMe,
]);

export const ACCESS = {
  // Reports someone works on rather than filed themselves.
  caseReports: { any: [PERM.reportReadAll, PERM.reportReadSubordinates, PERM.reportReadAssigned] },
  orgOverview: { all: [PERM.systemStats, PERM.reportReadAll] },
  messagesInternal: { all: [PERM.messageReadInternal] },
  analytics: { all: [PERM.systemStats] },
  // The audit log (XPAI-152): the tenant admin only.
  auditLogs: { all: [PERM.tenantManage] },
  // Any staff account. The list is filtered server-side to the caller plus the
  // roles in their role's `viewable_roles` (admins see everyone); creating,
  // editing and resetting are admin-only and gated on the screen itself.
  // An entity admin (entity:manage_own) runs one entity's cases and portal
  // look, not the organization's people (ENTITY_ADMIN.md §2).
  users: { staff: true, none: [PERM.entityManageOwn] },
  team: { staff: true },
  // Reporters hold report_type:read too (to pick a type when filing), so
  // reading alone doesn't open the staff page: it also takes managing types
  // or working on other people's reports.
  reportTypes: {
    all: [PERM.reportTypeRead],
    any: [PERM.reportTypeManage, PERM.reportReadAll, PERM.reportReadSubordinates, PERM.reportReadAssigned],
  },
  reportTypesManage: { all: [PERM.reportTypeManage] },
  // The backend serves question sets to "Manager, Admin" — the pair that holds
  // report_type:manage by default.
  questionSets: { all: [PERM.reportTypeManage] },
  // Roles & Permissions — every role with its permissions, the catalog, the
  // access matrix — is admin only. Other staff get a trimmed role list
  // (names for labels and filters) from GET /org-roles/, nothing more.
  roles: { all: [PERM.roleManage] },
  // Role names for labels, pickers and filters: any staff account.
  roleNames: { staff: true },
  // Your account: everyone can change their password; only an admin can
  // change their own name or email.
  account: { staff: true },
  settings: { all: [PERM.organizationRead] },
  agents: { all: [PERM.agentRead] },
  agentsManage: { all: [PERM.agentRead, PERM.agentManage] },
  // The policy knowledge base, read-only, for someone who may read policy but
  // not see agents (agent:kb_read, XPAI-19).
  agentKb: { any: [PERM.agentRead, PERM.agentKbRead] },
  // Non-admins with org_hierarchy:read get the org chart (levels and people),
  // read-only, and nothing else; the rest of the section is admin only.
  // The organization's region and jurisdiction pack: any staff member reads packs.
  jurisdiction: { staff: true },
  // Legal entities: entity:manage requires entity:read.
  entities: { all: [PERM.entityRead] },
  // Retention: the summary and legal holds need report:manage (XPAI-169);
  // the cases due for a decision need retention:review (XPAI-203).
  retention: { any: [PERM.reportManage, PERM.retentionReview] },
  entitiesManage: { all: [PERM.entityRead, PERM.entityManage] },
  // Portal addresses are tenant-admin only; branding and posters are also
  // open to an entity admin for their own entity (ENTITY_ADMIN.md §3).
  tenantSettings: { all: [PERM.tenantManage] },
  // Messages to reporters (XPAI-211): the tenant admin for the tenant and
  // every entity, an entity admin for their own entity.
  messageTemplates: { any: [PERM.tenantManage, PERM.entityManageOwn] },
  // Change requests (four-eyes, XPAI-212): any staff member may open the page
  // to see and withdraw their own; the menu entry is for approvers.
  changeRequests: { staff: true },
  changeRequestsMenu: { all: [PERM.configApprove] },
  // Investigation tasks (XPAI-162): the caller's own, across their cases.
  myTasks: { all: [PERM.caseInvestigate] },
  // HR checks (XPAI-131): the queue and case views need hr:detriment; the
  // counts are also open to the tenant admin.
  hrChecks: { all: [PERM.hrDetriment] },
  hrStats: { any: [PERM.hrDetriment, PERM.tenantManage] },
  // The AI register export (XPAI-144).
  aiRegister: { all: [PERM.tenantManage] },
  routingRules: { all: [PERM.routingManage] },
  ssoConnections: { all: [PERM.ssoManage] },
  portalAddresses: { all: [PERM.portalManage] },
  portalBranding: { any: [PERM.portalManage, PERM.entityManageOwn] },
  posters: { any: [PERM.portalManage, PERM.entityManageOwn] },
  // The entity admin role carries org_hierarchy:read for the backend's own
  // use, but the org chart isn't theirs to see (ENTITY_ADMIN.md §2).
  hierarchy: { all: [PERM.hierarchyRead], none: [PERM.entityManageOwn] },
  hierarchyAdmin: { all: [PERM.hierarchyManage] },
  voiceProfile: { all: [PERM.voiceProfileRead] },

  // The self-service reporter portal: only reporter accounts read their own
  // reports; no staff role carries this permission.
  reporterPortal: { all: [PERM.reportReadOwn] },

  // "Log a report" (XPAI-119). An intake officer may hold only this, so it
  // opens the staff area on its own.
  manualEntry: { all: [PERM.caseManualEntry] },

  // The Board and Audit Committee pack (XPAI-177). It covers every case, so
  // the role also needs read-all (the server says read_all_required otherwise).
  boardPack: { all: [PERM.boardPackManage, PERM.reportReadAll] },
};

/** The permissions array for a user, tolerating a user object that predates v2. */
export const getPermissions = (user) =>
  Array.isArray(user?.permissions) ? user.permissions : [];

/**
 * True when `permissions` satisfies `rule`. A missing rule means no
 * requirement. `staff: true` asks for a staff session: some permission the
 * reporter identity doesn't have.
 */
export const satisfies = (permissions, rule) => {
  if (!rule) return true;
  const held = permissions instanceof Set ? permissions : new Set(permissions ?? []);
  const all = rule.all ?? [];
  const any = rule.any ?? [];
  const none = rule.none ?? [];
  if (none.some((p) => held.has(p))) return false;
  if (rule.staff && ![...held].some((p) => !REPORTER_IDENTITY.has(p))) return false;
  return all.every((p) => held.has(p)) && (any.length === 0 || any.some((p) => held.has(p)));
};

/** `satisfies`, reading the permissions off a user. */
export const userCan = (user, rule) => satisfies(getPermissions(user), rule);

/**
 * Whether this user may approve a report type: make it active, or change the
 * form or settings of one that is live (XPAI-104). The backend allows only the
 * organization's fixed admin role, and no permission says so, so this is the
 * one check on a role code. `admin` is a fixed code organizations cannot
 * rename or remove. Anyone else who tries gets 403 `approval_required`.
 */
// eslint-disable-next-line no-restricted-syntax -- the server's approval rule is the fixed admin role, not a permission
export const canApproveReportTypes = (user) => user?.role === 'admin';
