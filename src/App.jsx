import { lazy, useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
// App.css is imported by index.css so Tailwind can read its tokens in @theme
import ProtectedRoute from './components/auth/ProtectedRoute'
import AnonymousOnlyRoute from './components/auth/AnonymousOnlyRoute'
import MainLayout from './MainLayout'
import PublicLayout from './components/layout/PublicLayout'
import PageNotFound from './components/auth/PageNotFound'
import PortalNotFound from './components/public/PortalNotFound'
import AdminLayout from './components/layout/AdminLayout'
import DashboardLayout from './components/layout/DashboardLayout'
import { useAuthStore } from './store/authStore'
import { ToastContainer } from 'react-toastify'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import SEO from './components/seo/SEO'
import { RequireAccess } from './components/auth/ProtectedRoute'
import { ACCESS } from './utils/permissions'
import { hasStaffAccess, STAFF_AREA } from './utils/navigation'
import { useToastsOutOfTabOrder } from './hooks/useToastsOutOfTabOrder'
import { PageSuspense } from './components/layout/PageOutlet'

// Every page loads on demand: a reporter on a phone downloads the screens
// they open, not the staff area (XPAI-110). Layouts render pages through
// PageOutlet, which shows a spinner meanwhile and a retry if one can't load.
const Login = lazy(() => import('./pages/public/Login'))
const ForgetPassword = lazy(() => import('./pages/public/ForgetPassword'))
const SubmitAnonymous = lazy(() => import('./pages/public/SubmitAnonymous'))
const TrackReport = lazy(() => import('./pages/public/TrackReport'))
const ReportDetails = lazy(() => import('./pages/public/ReportDetails'))
const EditAnonymousDraft = lazy(() => import('./pages/public/EditAnonymousDraft'))
const ReporterDashboard = lazy(() => import('./pages/reporter/Dashboard'))
const SubmitReport = lazy(() => import('./pages/reporter/SubmitReport'))
const MyReports = lazy(() => import('./pages/reporter/MyReports'))
const ReportDetail = lazy(() => import('./pages/reporter/ReportDetail'))
const EditDraftReport = lazy(() => import('./pages/reporter/EditDraftReport'))
const Messages = lazy(() => import('./pages/reporter/Messages'))
const StaffDashboard = lazy(() => import('./pages/staff/Dashboard'))
const Operations = lazy(() => import('./pages/staff/Operations'))
const LogReport = lazy(() => import('./pages/staff/LogReport'))
const ProgrammeKpis = lazy(() => import('./pages/staff/ProgrammeKpis'))
const SlaHistory = lazy(() => import('./pages/staff/SlaHistory'))
const BoardPacks = lazy(() => import('./pages/staff/BoardPacks'))
const BoardPack = lazy(() => import('./pages/staff/BoardPack'))
const AllReports = lazy(() => import('./pages/compliance/AllReports'))
const MyCases = lazy(() => import('./pages/compliance/MyCases'))
const MyTasks = lazy(() => import('./pages/compliance/MyTasks'))
const HrChecks = lazy(() => import('./pages/hr/HrChecks'))
const HrCase = lazy(() => import('./pages/hr/HrCase'))
const Team = lazy(() => import('./pages/compliance/Team'))
const Analytics = lazy(() => import('./pages/compliance/Analytics'))
const CaseDetail = lazy(() => import('./pages/compliance/CaseDetail'))
const ComplianceMessages = lazy(() => import('./pages/compliance/Messages'))
const ReportTypes = lazy(() => import('./pages/admin/ReportTypes'))
const Users = lazy(() => import('./pages/admin/Users'))
const Settings = lazy(() => import('./pages/admin/Settings'))
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'))
const CreateReportType = lazy(() => import('./pages/admin/CreateReportType'))
const EditReportType = lazy(() => import('./pages/admin/EditReportType'))
const ViewReportType = lazy(() => import('./pages/admin/ViewReportType'))
const SharedSections = lazy(() => import('./pages/admin/SharedSections'))
const SharedSectionEditor = lazy(() => import('./pages/admin/SharedSectionEditor'))
const Workflows = lazy(() => import('./pages/admin/Workflows'))
const WorkflowEditor = lazy(() => import('./pages/admin/WorkflowEditor'))
const Agents = lazy(() => import('./pages/admin/Agents'))
const Summarizer = lazy(() => import('./pages/admin/Summarizer'))
const Hierarchy = lazy(() => import('./pages/admin/Hierarchy'))
const KnowledgeBase = lazy(() => import('./pages/admin/KnowledgeBase'))
const AgentActivity = lazy(() => import('./pages/admin/AgentActivity'))
const QuestionSets = lazy(() => import('./pages/admin/QuestionSets'))
const VoiceProfile = lazy(() => import('./pages/admin/VoiceProfile'))
const Account = lazy(() => import('./pages/admin/Account'))
const Entities = lazy(() => import('./pages/admin/Entities'))
const Retention = lazy(() => import('./pages/admin/Retention'))
const Jurisdiction = lazy(() => import('./pages/admin/Jurisdiction'))
const Portal = lazy(() => import('./pages/admin/Portal'))
const NamedSignIn = lazy(() => import('./pages/public/NamedSignIn'))
const SsoCallback = lazy(() => import('./pages/public/SsoCallback'))
const SsoConnections = lazy(() => import('./pages/admin/SsoConnections'))
const RoutingRules = lazy(() => import('./pages/admin/RoutingRules'))
const TenantSettings = lazy(() => import('./pages/admin/TenantSettings'))
const MessageTemplates = lazy(() => import('./pages/admin/MessageTemplates'))
const InterviewTemplates = lazy(() => import('./pages/admin/InterviewTemplates'))
const ChangeRequests = lazy(() => import('./pages/admin/ChangeRequests'))
const AiRegister = lazy(() => import('./pages/admin/AiRegister'))
const Posters = lazy(() => import('./pages/admin/Posters'))
const ChangePassword = lazy(() => import('./pages/reporter/ChangePassword'))
const SetPassword = lazy(() => import('./pages/auth/SetPassword'))
const PrivacyPolicy = lazy(() => import('./pages/public/PrivacyPolicy'))
const TermsConditions = lazy(() => import('./pages/public/TermsConditions'))
const CookiePolicy = lazy(() => import('./pages/public/CookiePolicy'))
const Compliance = lazy(() => import('./pages/public/Compliance'))
const Security = lazy(() => import('./pages/public/Security'))
const Accessibility = lazy(() => import('./pages/public/Accessibility'))
const Help = lazy(() => import('./pages/public/HelpCenter'))
const HowToUse = lazy(() => import('./pages/public/HowToUse'))
const Roles = lazy(() => import('./pages/admin/Roles'))
const Home = lazy(() => import('./pages/public/Home'))
const Pricing = lazy(() => import('./pages/public/Pricing'))
const Checkout = lazy(() => import('./pages/public/Checkout'))
const Contact = lazy(() => import('./pages/public/Contact'))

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
        <Route path="/set-password" element={<PageSuspense><SetPassword /></PageSuspense>} />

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
          // The message is a bare text node in the toast's flex row, so the
          // wrapper's auto margin puts the X at the toast's end however short
          // the message is, and its padding keeps it clear of a long one.
          <span className="ms-auto flex shrink-0 ps-2">
            <button
              type="button"
              onClick={closeToast}
              aria-label={t('toast.close')}
              // Not the library's Toastify__close-button class: its unlayered
              // `color: #fff` beat these classes and left a white X on the white
              // toast. The toast keeps the library's light colours in both themes,
              // so the X takes the toast's text colour (4.6:1 on white).
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded text-[color:var(--toastify-text-color-light)] hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </span>
        )}
        hideProgressBar


      />
    </Router>
  )
}

export default App
