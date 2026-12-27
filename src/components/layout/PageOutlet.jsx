// src/components/layout/PageOutlet.jsx
//
// Where a layout renders its page. Pages are loaded on demand (App.jsx), so a
// reporter on a phone downloads the screens they open, not the whole staff
// area (XPAI-110). While a page loads, the layout's header stays and a spinner
// fills the content area. If the page can't load (the connection dropped, or a
// new release replaced the old files), the reporter gets a message and a way
// to try again instead of a blank screen.
import { Component, Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RefreshCw, WifiOff } from "lucide-react";
import LoadingSpinner from "./LoadingSpinner";
import Button from "../ui/Button";

const LoadFailed = () => {
  const { t } = useTranslation("common");
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <WifiOff className="h-10 w-10 text-ink-subtle" aria-hidden="true" />
      <h2 className="mt-4 text-lg font-semibold text-ink">{t("pageLoad.title")}</h2>
      <p className="mt-2 text-sm text-ink-muted">{t("pageLoad.body")}</p>
      <Button className="mt-6" onClick={() => window.location.reload()}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        {t("pageLoad.retry")}
      </Button>
    </div>
  );
};

class PageErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Page failed to load:", error?.message || error);
  }

  render() {
    return this.state.failed ? <LoadFailed /> : this.props.children;
  }
}

/** The page fallback alone, for routes outside a layout. */
export const PageSuspense = ({ children }) => {
  const { pathname } = useLocation();
  return (
    // Keyed on the address: moving to another page clears an earlier failure.
    <PageErrorBoundary key={pathname}>
      <Suspense fallback={<LoadingSpinner className="py-24" />}>{children}</Suspense>
    </PageErrorBoundary>
  );
};

const PageOutlet = () => (
  <PageSuspense>
    <Outlet />
  </PageSuspense>
);

export default PageOutlet;
