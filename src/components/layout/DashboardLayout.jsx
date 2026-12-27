import { useTranslation } from "react-i18next"
import PageOutlet from "./PageOutlet";
import OfflineNotice from "./OfflineNotice";
import { appStartPath, useAppManifest } from "../../hooks/useAppManifest";
import { useParams } from "react-router-dom"
import Navbar from "./Navbar"
import RouteAnnouncer from "./RouteAnnouncer"
import Sidebar from "./Sidebar"
import AIChatWidget from "./LazyChatWidget"
import PortalFooter from "./PortalFooter"
import TestModeBanner from "../public/TestModeBanner"

const DashboardLayout = () => {
  const { t } = useTranslation("common");
  const { orgSlug } = useParams();
  useAppManifest(appStartPath(orgSlug, "/reporter/dashboard"));
  return (
  <div className="min-h-screen flex flex-col bg-canvas text-ink">
    <a href="#main-content" className="skip-link">{t("layout.skipToMain")}</a>
    <Navbar />
    <OfflineNotice />
    {/* A reporter who came in through the test link files test cases (XPAI-213). */}
    {orgSlug && <TestModeBanner orgSlug={orgSlug} />}
    <div className="flex flex-1 min-w-0">
      <Sidebar />
      {/* min-w-0 lets wide children (tables, charts) scroll inside the main
          column instead of forcing the whole page sideways */}
      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 outline-none px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
        <RouteAnnouncer />
        <div className="mx-auto w-full max-w-7xl">
          <PageOutlet />
        </div>
      </main>
    </div>
    <PortalFooter />
    <AIChatWidget />
  </div>
  );
}

export default DashboardLayout
