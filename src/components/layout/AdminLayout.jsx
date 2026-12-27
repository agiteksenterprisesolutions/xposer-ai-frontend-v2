import { useEffect } from "react";
import PageOutlet from "./PageOutlet";
import { useParams } from "react-router-dom";
import { appStartPath, useAppManifest } from "../../hooks/useAppManifest";
import { STAFF_AREA } from "../../utils/navigation";
import { useTranslation } from "react-i18next"
import { STAFF_LANGUAGES } from "../../i18n";
import Navbar from "./Navbar";
import RouteAnnouncer from "./RouteAnnouncer";
import Sidebar from "./Sidebar";
import { useUIStore } from "../../store/uiStore";

const AdminLayout = () => {
  // Set by a page that fills the content area itself (the workflow builder).
  const fullBleed = useUIStore((state) => state.fullBleed);
  const { t, i18n } = useTranslation("common");
  const { orgSlug } = useParams();
  useAppManifest(appStartPath(orgSlug, `/${STAFF_AREA}/dashboard`));
  // Staff screens are in English and Arabic only (XPAI-112). Someone who chose
  // a reporter-only language on the portal sees them in English.
  const lang = i18n.resolvedLanguage;
  useEffect(() => {
    if (lang && !STAFF_LANGUAGES.some((l) => l.code === lang)) i18n.changeLanguage("en");
  }, [lang, i18n]);
  return (
  <div className="min-h-screen flex flex-col bg-canvas text-ink">
    <a href="#main-content" className="skip-link">{t("layout.skipToMain")}</a>
    <Navbar languages={STAFF_LANGUAGES} />
    <div className="flex flex-1 min-w-0">
      <Sidebar />
      {/* min-w-0 lets wide children (tables, charts) scroll inside the main
          column instead of forcing the whole page sideways */}
      <main id="main-content" tabIndex={-1} className={`outline-none ${fullBleed ? "flex-1 min-w-0" : "flex-1 min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8"}`}>
        <RouteAnnouncer />
        <div className={fullBleed ? "" : "mx-auto w-full max-w-7xl"}>
          <PageOutlet />
        </div>
      </main>
    </div>
  </div>
  );
};

export default AdminLayout;
