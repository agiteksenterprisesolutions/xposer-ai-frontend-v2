// src/hooks/useAppManifest.js
//
// Where the installed app opens (XPAI-110). One build serves every
// organization, so the manifest file can't name a portal. Each layout points
// <link rel="manifest"> at /manifest.webmanifest?start=<path>, and the service
// worker (public/sw.js) answers with that path as start_url and id: an app
// installed from an organization's portal opens on that portal, and each
// organization's is a separate app. Nothing is stored on the phone for it.
// Without the service worker the plain file applies (start_url "/").
import { useEffect } from "react";

const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

/** The start path for a portal address, or "/" when it isn't one. */
export const appStartPath = (orgSlug, rest = "") => {
  if (!orgSlug || !SLUG.test(orgSlug)) return "/";
  return `/${orgSlug}${rest}`;
};

export const useAppManifest = (startPath) => {
  useEffect(() => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return undefined;
    const point = () => {
      // The browser reads the manifest again whenever the address changes;
      // `sw` makes it a new address once the service worker can answer it.
      const sw = navigator.serviceWorker?.controller ? "&sw=1" : "";
      link.setAttribute("href", `/manifest.webmanifest?start=${encodeURIComponent(startPath)}${sw}`);
    };
    point();
    navigator.serviceWorker?.addEventListener("controllerchange", point);
    return () => navigator.serviceWorker?.removeEventListener("controllerchange", point);
  }, [startPath]);
};
