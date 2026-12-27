import { useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
// App.css is imported by index.css so Tailwind can read its tokens in @theme
// import Home from './pages/public/Home'
import Login from './pages/public/Login'
// import Register from './pages/public/Register'
import ForgetPassword from './pages/public/ForgetPassword'
import SubmitAnonymous from './pages/public/SubmitAnonymous'
import TrackReport from './pages/public/TrackReport'
import ReportDetails from './pages/public/ReportDetails'
import EditAnonymousDraft from './pages/public/EditAnonymousDraft'

// Reporter pages
import ReporterDashboard from './pages/reporter/Dashboard'
import SubmitReport from './pages/reporter/SubmitReport'
import MyReports from './pages/reporter/MyReports'
import ReportDetail from './pages/reporter/ReportDetail'
import EditDraftReport from './pages/reporter/EditDraftReport'
import Messages from './pages/reporter/Messages'

// Staff pages — one area, each page gated on the permission it needs
import StaffDashboard from './pages/staff/Dashboard'
import Operations from './pages/staff/Operations'
import LogReport from './pages/staff/LogReport'
import ProgrammeKpis from './pages/staff/ProgrammeKpis'
import SlaHistory from './pages/staff/SlaHistory'
import BoardPacks from './pages/staff/BoardPacks'
import BoardPack from './pages/staff/BoardPack'
import AllReports from './pages/compliance/AllReports'
import MyCases from './pages/compliance/MyCases'
import MyTasks from './pages/compliance/MyTasks'
import HrChecks from './pages/hr/HrChecks'
import HrCase from './pages/hr/HrCase'
import Team from './pages/compliance/Team'
import Analytics from './pages/compliance/Analytics'
import CaseDetail from './pages/compliance/CaseDetail'
import ComplianceMessages from './pages/compliance/Messages'

import ReportTypes from './pages/admin/ReportTypes'
import Users from './pages/admin/Users'
import Settings from './pages/admin/Settings'
import AuditLogs from './pages/admin/AuditLogs'
import CreateReportType from './pages/admin/CreateReportType'
import EditReportType from './pages/admin/EditReportType'
import ViewReportType from './pages/admin/ViewReportType'
import SharedSections from './pages/admin/SharedSections'
import SharedSectionEditor from './pages/admin/SharedSectionEditor'
import Workflows from './pages/admin/Workflows'
import WorkflowEditor from './pages/admin/WorkflowEditor'
import Agents from './pages/admin/Agents'
import Summarizer from './pages/admin/Summarizer'
import Hierarchy from './pages/admin/Hierarchy'
import KnowledgeBase from './pages/admin/KnowledgeBase'
import AgentActivity from './pages/admin/AgentActivity'
import QuestionSets from './pages/admin/QuestionSets'
import VoiceProfile from './pages/admin/VoiceProfile'
import Account from './pages/admin/Account'
import Entities from './pages/admin/Entities'
import Retention from './pages/admin/Retention'
import Jurisdiction from './pages/admin/Jurisdiction'
import Portal from './pages/admin/Portal';
import NamedSignIn from './pages/public/NamedSignIn';
import SsoCallback from './pages/public/SsoCallback';
import SsoConnections from './pages/admin/SsoConnections';
import RoutingRules from './pages/admin/RoutingRules';
import TenantSettings from './pages/admin/TenantSettings';
import MessageTemplates from './pages/admin/MessageTemplates'
import InterviewTemplates from './pages/admin/InterviewTemplates'
import ChangeRequests from './pages/admin/ChangeRequests';
import AiRegister from './pages/admin/AiRegister';
import Posters from './pages/admin/Posters';
import ChangePassword from './pages/reporter/ChangePassword'
import SetPassword from './pages/auth/SetPassword'

import ProtectedRoute from './components/auth/ProtectedRoute'
import AnonymousOnlyRoute from './components/auth/AnonymousOnlyRoute'
import MainLayout from './MainLayout'
import PrivacyPolicy from './pages/public/PrivacyPolicy'
import TermsConditions from './pages/public/TermsConditions'
import CookiePolicy from './pages/public/CookiePolicy'
import Compliance from './pages/public/Compliance'
import Security from './pages/public/Security'
import Accessibility from './pages/public/Accessibility'
import Help from './pages/public/HelpCenter'
import HowToUse from './pages/public/HowToUse'
import PublicLayout from './components/layout/PublicLayout'
import PageNotFound from './components/auth/PageNotFound'
import PortalNotFound from './components/public/PortalNotFound'
import AdminLayout from './components/layout/AdminLayout'
import DashboardLayout from './components/layout/DashboardLayout'
import Roles from './pages/admin/Roles'
import { useAuthStore } from './store/authStore'
import Home from './pages/public/Home'
import Pricing from './pages/public/Pricing'
import Checkout from './pages/public/Checkout'
import Contact from './pages/public/Contact'
import { ToastContainer } from 'react-toastify'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SEO from './components/seo/SEO'
import { RequireAccess } from './components/auth/ProtectedRoute'
import { ACCESS } from './utils/permissions'
import { hasStaffAccess, STAFF_AREA } from './utils/navigation'
import { useToastsOutOfTabOrder } from './hooks/useToastsOutOfTabOrder'

// v1 had one area per fixed role. Bookmarks and emailed links into them land
// on the same page in the staff area, where the page's own permission applies.
const LegacyStaffRedirect = () => {
  const { orgSlug, '*': rest } = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={`/${orgSlug}/${STAFF_AREA}/${rest || 'dashboard'}${search}${hash}`} replace />;
};

// Shorthand for a staff page that needs `access`.
const gate = (access, element) => <RequireAccess access={access}>{element}</RequireAccess>;

function App() {
  useToastsOutOfTabOrder()
  const { t } = useTranslation('common')
  // Permissions are resolved per request on the server; the copy persisted
  // with the session may predate a role edit, so refetch it on every start.
  useEffect(() => {
    useAuthStore.getState().refreshUser();
  }, []);

  return (
    <Router>
      {/* Site-wide defaults; any <SEO /> mounted inside a page overrides these. */}
      <SEO />
      <Routes>
        {/* Outside every layout: an account on its default password can call
            nothing else, so nothing else may render around it. */}
        <Route path="/set-password" element={<SetPassword />} />

        <Route path="/" element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="login" element={<Login />} />
          <Route path="pricing" element={<Pricing />} />
          {/* <Route path="register" element={<Register />} /> */}
          <Route path="forget-password" element={<ForgetPassword />} />
          <Route path="privacy" element={<PrivacyPolicy />} />
          <Route path="terms" element={<TermsConditions />} />
          <Route path='cookie-policy' element={<CookiePolicy />} />
          <Route path='compliance' element={<Compliance />} />
          <Route path='security' element={<Security />} />
          <Route path='accessibility' element={<Accessibility />} />
          <Route path='help' element={<Help />} />
          <Route path='how-to-use' element={<HowToUse />} />
          <Route path="track-report" element={<TrackReport />} />
          <Route path="pricing" element={<Pricing />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="contact" element={<Contact />} />
        </Route>

        <Route path="/:orgSlug" element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="login" element={<Login />} />
          <Route path="pricing" element={<Pricing />} />
          {/* <Route path="register" element={<Register />} /> */}
          <Route path="forget-password" element={<ForgetPassword />} />
          <Route path="privacy" element={<PrivacyPolicy />} />
          <Route path="terms" element={<TermsConditions />} />
          <Route path='cookie-policy' element={<CookiePolicy />} />
          <Route path='compliance' element={<Compliance />} />
          <Route path='security' element={<Security />} />
          <Route path='accessibility' element={<Accessibility />} />
          <Route path='help' element={<Help />} />
          <Route path='how-to-use' element={<HowToUse />} />
          <Route path='pricing' element={<Pricing />} />
          <Route path='checkout' element={<Checkout />} />
          <Route path="contact" element={<Contact />} />
        </Route>

        {/* Public Layout */}
        <Route path='/:orgSlug' element={<PublicLayout requireOrg />}>
          <Route
            path="submit-anonymous"
            element={
              <AnonymousOnlyRoute>
                <SubmitAnonymous />
              </AnonymousOnlyRoute>
            }
          />
          <Route path="report-named" element={<NamedSignIn />} />
          <Route path="track-report" element={<TrackReport />} />
          <Route path="report-details/:id" element={<ReportDetails />} />
          <Route
            path="edit-draft/:reportNumber"
            element={
              <AnonymousOnlyRoute>
                <EditAnonymousDraft />
              </AnonymousOnlyRoute>
            }
          />
          <Route path="checkout" element={<Checkout />} />
          <Route path="contact" element={<Contact />} />
        </Route>

        {/* Reporter portal — accounts that read their own reports */}
        <Route
          path='/:orgSlug/reporter'
          element={
            <ProtectedRoute access={ACCESS.reporterPortal} redirectIfDenied>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<ReporterDashboard />} />
          <Route path="submit" element={<SubmitReport />} />
          <Route path="reports" element={<MyReports />} />
          <Route path="reports/:id" element={<ReportDetail />} />
          <Route path="reports/:id/edit" element={<EditDraftReport />} />
          <Route path="messages" element={<Messages />} />
          <Route path="change-password" element={<ChangePassword />} />
          <Route path='track-report' element={<TrackReport />} />
          {/* An address in the area that matches no page (XPAI-49). */}
          <Route path="*" element={<PageNotFound />} />
        </Route>

        {/* Staff — one area for every organization-defined role. The area
            admits anyone who can open some page in it; each page then checks
            the permission it needs. The sidebar reads the same rules
            (utils/navigation.js), so it never links to a page that refuses. */}
        <Route
          path={`/:orgSlug/${STAFF_AREA}`}
          element={
            <ProtectedRoute access={hasStaffAccess} redirectIfDenied>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={gate(ACCESS.caseReports, <StaffDashboard />)} />
          <Route path="operations" element={gate(ACCESS.caseReports, <Operations />)} />
          <Route path="kpis" element={gate(ACCESS.caseReports, <ProgrammeKpis />)} />
          <Route path="sla-history" element={gate(ACCESS.caseReports, <SlaHistory />)} />
          <Route path="board-pack" element={gate(ACCESS.boardPack, <BoardPacks />)} />
          <Route path="board-pack/:id" element={gate(ACCESS.boardPack, <BoardPack />)} />
          <Route path="reports" element={gate(ACCESS.caseReports, <AllReports />)} />
          <Route path="log-report" element={gate(ACCESS.manualEntry, <LogReport />)} />
          <Route path="cases/:id" element={gate(ACCESS.caseReports, <CaseDetail />)} />
          <Route path="my-cases" element={gate(ACCESS.caseReports, <MyCases />)} />
          <Route path="my-tasks" element={gate(ACCESS.myTasks, <MyTasks />)} />
          <Route path="hr-checks" element={gate(ACCESS.hrChecks, <HrChecks />)} />
          <Route path="hr-checks/:reportId" element={gate(ACCESS.hrChecks, <HrCase />)} />
          <Route path="messages" element={gate(ACCESS.messagesInternal, <ComplianceMessages />)} />
          <Route path="team" element={gate(ACCESS.team, <Team />)} />
          <Route path="analytics" element={gate(ACCESS.analytics, <Analytics />)} />
          <Route path="users" element={gate(ACCESS.users, <Users />)} />
          <Route path="report-types" element={gate(ACCESS.reportTypes, <ReportTypes />)} />
          <Route path="routing-rules" element={gate(ACCESS.routingRules, <RoutingRules />)} />
          <Route path="report-types/shared-sections" element={gate(ACCESS.reportTypesManage, <SharedSections />)} />
          <Route path="report-types/shared-sections/:key" element={gate(ACCESS.reportTypesManage, <SharedSectionEditor />)} />
          <Route path="report-types/:id/view" element={gate(ACCESS.reportTypes, <ViewReportType />)} />
          <Route path="report-types/:id" element={gate(ACCESS.reportTypesManage, <EditReportType />)} />
          <Route path="create-report-type" element={gate(ACCESS.reportTypesManage, <CreateReportType />)} />
          <Route path="roles" element={gate(ACCESS.roles, <Roles />)} />
          <Route path="settings" element={gate(ACCESS.settings, <Settings />)} />
          <Route path="audit" element={gate(ACCESS.auditLogs, <AuditLogs />)} />
          <Route path="agents" element={gate(ACCESS.agents, <Agents />)} />
          <Route path="summarizer" element={gate(ACCESS.agents, <Summarizer />)} />
          <Route path="hierarchy" element={gate(ACCESS.hierarchy, <Hierarchy />)} />
          <Route path="tenant-settings" element={gate(ACCESS.tenantSettings, <TenantSettings />)} />
          <Route path="message-templates" element={gate(ACCESS.messageTemplates, <MessageTemplates />)} />
          <Route path="interview-templates" element={gate(ACCESS.tenantSettings, <InterviewTemplates />)} />
          <Route path="change-requests" element={gate(ACCESS.changeRequests, <ChangeRequests />)} />
          <Route path="ai-register" element={gate(ACCESS.aiRegister, <AiRegister />)} />
          <Route path="entities" element={gate(ACCESS.entities, <Entities />)} />
          <Route path="retention" element={gate(ACCESS.retention, <Retention />)} />
          <Route path="jurisdiction" element={gate(ACCESS.jurisdiction, <Jurisdiction />)} />
          <Route path="sso" element={gate(ACCESS.ssoConnections, <SsoConnections />)} />
          <Route path="portal" element={gate(ACCESS.portalBranding, <Portal />)} />
          <Route path="posters" element={gate(ACCESS.posters, <Posters />)} />
          <Route path="workflows" element={gate(ACCESS.agents, <Workflows />)} />
          <Route path="workflows/new" element={gate(ACCESS.agentsManage, <WorkflowEditor />)} />
          <Route path="workflows/:id" element={gate(ACCESS.agents, <WorkflowEditor />)} />
          {/* v1's fixed orchestration modes, replaced by workflows. The page
              is kept in the codebase but no longer reachable. */}
          <Route path="agent-config" element={<Navigate to="../workflows" replace />} />
          <Route path="agent-kb" element={gate(ACCESS.agentKb, <KnowledgeBase />)} />
          <Route path="agent-runs" element={gate(ACCESS.agents, <AgentActivity />)} />
          <Route path="question-sets" element={gate(ACCESS.questionSets, <QuestionSets />)} />
          <Route path="voice-profile" element={gate(ACCESS.voiceProfile, <VoiceProfile />)} />
          <Route path="account" element={gate(ACCESS.account, <Account />)} />
          {/* An address in the staff area that matches no page (XPAI-49):
              shown inside the layout, so the sidebar still works. */}
          <Route path="*" element={<PageNotFound />} />
        </Route>

        {/* Where Microsoft/Google send a named reporter back (SSO.md §2.5).
            One route for every tenant: the connection id says which. */}
        <Route path="/sso/callback/:connectionId" element={<PublicLayout />}>
          <Route index element={<SsoCallback />} />
        </Route>

        {/* An entity's reporter portal (XPAI-226): /acme/insurance. Static
            pages under /:orgSlug (login, pricing, track-report…) still win,
            which is why those names are reserved slugs (utils/portalSlugs). */}
        <Route path="/:orgSlug/:entitySlug" element={<PublicLayout />}>
          <Route index element={<Home />} />
        </Route>

        {/* v1 role areas, kept only as redirects into the staff area */}
        <Route path="/:orgSlug/admin/*" element={<LegacyStaffRedirect />} />
        <Route path="/:orgSlug/compliance/*" element={<LegacyStaffRedirect />} />
        <Route path="/:orgSlug/reviewer/*" element={<LegacyStaffRedirect />} />

        {/* Anything else, e.g. /acme/insurance/typo: the portal's one "page
            doesn't exist" screen (XPAI-49), never a blank page. */}
        <Route path="*" element={<PublicLayout />}>
          <Route path="*" element={<PortalNotFound />} />
        </Route>
      </Routes>

      {/* The library's own labels are English: the region ("Notifications
          Alt+T"), the close button ("close") and the progress bar
          ("notification timer", not configurable, so the bar is hidden).
          XPAI-229. */}
      <ToastContainer
        position="top-right"
        aria-label={t('toast.region')}
        closeButton={({ closeToast }) => (
          // react-toastify's own button is labelled "close" in English only (XPAI-229).
          <button
            type="button"
            onClick={closeToast}
            aria-label={t('toast.close')}
            className="Toastify__close-button flex h-6 w-6 shrink-0 items-center justify-center self-start rounded opacity-70 hover:opacity-100 focus-visible:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        hideProgressBar


      />
    </Router>
  )
}

export default App
