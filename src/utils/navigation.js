// src/utils/navigation.js
//
// Where a signed-in user can go, derived from permissions.
//
// Staff no longer have per-role areas (/admin, /compliance, /reviewer): an
// organization's roles are its own, so there is one staff area at
// /:orgSlug/staff and each page in it is shown to whoever holds the permission
// that page needs. The reporter portal stays at /:orgSlug/reporter.
import {
  KeyRound,
  MessagesSquare,
  History,
  Presentation,
  HeartHandshake,
  MessageSquareText,
  ListTodo,
  Route,
  SlidersHorizontal,
  Globe,
  QrCode,
  Home,
  Building,
  Landmark,
  FileText,
  FilePlus2,
  Users,
  Settings,
  ShieldCheck,
  Bot,
  BookOpen,
  Activity,
  ListChecks,
  AudioLines,
  ScrollText,
  FileClock,
  GitBranch,
  Network,
  UserRound,
  Archive,
  Gauge,
  ClipboardList,
  TrendingUp,
  ClipboardCheck,
} from 'lucide-react';
import { ACCESS, userCan } from './permissions';
import { SET_PASSWORD_PATH, mustChangePassword } from './passwordPolicy';

export const STAFF_AREA = 'staff';
export const REPORTER_AREA = 'reporter';

const orgBase = (orgSlug) => (orgSlug ? `/${orgSlug}` : '');

/** `/acme/staff/reports`, from `staffPath('acme', 'reports')`. */
export const staffPath = (orgSlug, subPath = 'dashboard') =>
  `${orgBase(orgSlug)}/${STAFF_AREA}/${subPath}`.replace(/\/+$/, '');

/** `/acme/reporter/reports`, from `reporterPath('acme', 'reports')`. */
export const reporterPath = (orgSlug, subPath = 'dashboard') =>
  `${orgBase(orgSlug)}/${REPORTER_AREA}/${subPath}`.replace(/\/+$/, '');

/** Where a report someone is working on opens. */
export const casePath = (orgSlug, reportId) => staffPath(orgSlug, `cases/${reportId}`);

/**
 * The staff sidebar, in display order and grouped under `section` headings.
 * `access` is the same rule the matching route enforces. `name` also feeds the
 * sidebar's data-tour ids, which the dashboard tours target — rename with care.
 * The first page a user can open is their home page, so keep Dashboard first.
 */
export const STAFF_NAV = [
  // Day-to-day case work
  { section: 'Overview', name: 'Dashboard', icon: Home, path: 'dashboard', access: ACCESS.caseReports },
  // Open cases right now, by risk, age, tier, entity and channel (XPAI-175).
  // The caller's own investigation tasks (XPAI-162).
  { section: 'Overview', name: 'My Tasks', icon: ListTodo, path: 'my-tasks', access: ACCESS.myTasks },
  { section: 'Overview', name: 'Operations', icon: Gauge, path: 'operations', access: ACCESS.caseReports },
  // Quarterly programme effectiveness KPIs (XPAI-180).
  { section: 'Overview', name: 'Programme KPIs', icon: TrendingUp, path: 'kpis', access: ACCESS.caseReports },
  // Past SLA performance for regulators (XPAI-176).
  { section: 'Overview', name: 'SLA History', icon: History, path: 'sla-history', access: ACCESS.caseReports },
  // The quarterly Board and Audit Committee pack (XPAI-177).
  { section: 'Overview', name: 'Board Pack', icon: Presentation, path: 'board-pack', access: ACCESS.boardPack },
  { section: 'Overview', name: 'All Reports', icon: FileText, path: 'reports', access: ACCESS.caseReports },
  // Reports received by post, in person or by phone, typed in by staff (XPAI-119).
  { section: 'Overview', name: 'Log a Report', icon: FilePlus2, path: 'log-report', access: ACCESS.manualEntry },
  // HR detriment checks (XPAI-131): hr:detriment only.
  { section: 'Overview', name: 'HR Checks', icon: HeartHandshake, path: 'hr-checks', access: ACCESS.hrChecks },
  { section: 'Overview', name: 'Retention', icon: Archive, path: 'retention', access: ACCESS.retention },
  // What reporters fill in, by form or by voice
  { section: 'Reporting', name: 'Report Types', icon: Settings, path: 'report-types', access: ACCESS.reportTypes },
  { section: 'Reporting', name: 'Routing Rules', icon: Route, path: 'routing-rules', access: ACCESS.routingRules },
  { section: 'Reporting', name: 'Voice Questions', icon: ListChecks, path: 'question-sets', access: ACCESS.questionSets },
  { section: 'Reporting', name: 'Voice Profile', icon: AudioLines, path: 'voice-profile', access: ACCESS.voiceProfile },
  // How reports are handled once they arrive
  { section: 'AI & Automation', name: 'AI Agents', icon: Bot, path: 'agents', access: ACCESS.agents },
  { section: 'AI & Automation', name: 'Workflows', icon: GitBranch, path: 'workflows', access: ACCESS.agents },
  { section: 'AI & Automation', name: 'Summarizer', icon: ScrollText, path: 'summarizer', access: ACCESS.agents },
  { section: 'AI & Automation', name: 'Knowledge Base', icon: BookOpen, path: 'agent-kb', access: ACCESS.agentKb },
  { section: 'AI & Automation', name: 'AI Activity', icon: Activity, path: 'agent-runs', access: ACCESS.agents },
  // What AI the organization uses, for its records and regulators (XPAI-144).
  { section: 'AI & Automation', name: 'AI Register', icon: ClipboardList, path: 'ai-register', access: ACCESS.aiRegister },
  // Who works here and what they may do
  { section: 'Organization', name: 'User Management', icon: Users, path: 'users', access: ACCESS.users },
  { section: 'Organization', name: 'Roles & Permissions', icon: ShieldCheck, path: 'roles', access: ACCESS.roles },
  { section: 'Organization', name: 'Reporting Hierarchy', icon: Network, path: 'hierarchy', access: ACCESS.hierarchy },
  { section: 'Organization', name: 'Change Requests', icon: ClipboardCheck, path: 'change-requests', access: ACCESS.changeRequestsMenu },
  // Who did what, and when (XPAI-152): the tenant admin only.
  { section: 'Organization', name: 'Audit Log', icon: FileClock, path: 'audit', access: ACCESS.auditLogs },
  { section: 'Organization', name: 'Organization Defaults', icon: SlidersHorizontal, path: 'tenant-settings', access: ACCESS.tenantSettings },
  // Messages to reporters (XPAI-211).
  { section: 'Organization', name: 'Reporter Messages', icon: MessageSquareText, path: 'message-templates', access: ACCESS.messageTemplates },
  // Interview templates (XPAI-165).
  { section: 'Organization', name: 'Interview Templates', icon: MessagesSquare, path: 'interview-templates', access: ACCESS.tenantSettings },
  { section: 'Organization', name: 'Legal Entities', icon: Building, path: 'entities', access: ACCESS.entities },
  { section: 'Organization', name: 'Jurisdiction', icon: Landmark, path: 'jurisdiction', access: ACCESS.jurisdiction },
  // The reporter portal: its addresses and look, and printable QR posters.
  { section: 'Organization', name: 'Reporter Sign-in', icon: KeyRound, path: 'sso', access: ACCESS.ssoConnections },
  { section: 'Organization', name: 'Portal & Branding', icon: Globe, path: 'portal', access: ACCESS.portalBranding },
  { section: 'Organization', name: 'QR Posters', icon: QrCode, path: 'posters', access: ACCESS.posters },
  // Your own name, email and password.
  { section: 'Account', name: 'My Account', icon: UserRound, path: 'account', access: ACCESS.account },
];

/** The staff nav items this user may open. */
export const staffNavFor = (user) => STAFF_NAV.filter((item) => userCan(user, item.access));

/** True when the user can open at least one page in the staff area. */
export const hasStaffAccess = (user) => staffNavFor(user).length > 0;

/**
 * The page a signed-in user lands on: the first staff page they can open, else
 * the reporter portal, else nothing. `null` means the account holds no
 * permission that opens any page — the caller shows a "no access" state rather
 * than redirecting, which would loop.
 */
export const getHomePath = (user) => {
  if (!user) return null;
  const orgSlug = user.organization_slug;

  if (user.is_anonymous) return `${orgBase(orgSlug)}/track-report`;

  // Nothing else loads until the default password is replaced.
  if (mustChangePassword(user)) return SET_PASSWORD_PATH;

  const [firstStaffPage] = staffNavFor(user);
  if (firstStaffPage) return staffPath(orgSlug, firstStaffPage.path);

  if (userCan(user, ACCESS.reporterPortal)) return reporterPath(orgSlug);

  return null;
};

/**
 * The portal home: /, /acme, or an entity's portal /acme/insurance. Its header
 * is fixed over the hero rather than sticky, so anything placed under the
 * header there has to leave room for it (Navbar, TestModeBanner).
 */
export const isPortalHome = (pathname, orgSlug, entitySlug) => {
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === '/') return true;
  if (!orgSlug) return false;
  return path === `/${orgSlug}` || Boolean(entitySlug && path === `/${orgSlug}/${entitySlug}`);
};
