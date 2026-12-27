// src/components/layout/OfflineNotice.jsx
//
// A strip under the header while the phone has no connection (XPAI-110), so a
// reporter on a patchy mobile network knows why sending or loading fails and
// that nothing was sent.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WifiOff } from "lucide-react";

const OfflineNotice = () => {
  const { t } = useTranslation("common");
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);

  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // role="status" announces the change without taking focus.
  return (
    <div role="status">
      {offline && (
        <div className="flex items-center justify-center gap-2 border-b border-line bg-subtle px-4 py-2 text-center text-sm text-ink">
          <WifiOff className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <span>{t("offline.notice")}</span>
        </div>
      )}
    </div>
  );
};

export default OfflineNotice;
