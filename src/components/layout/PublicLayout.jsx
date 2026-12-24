import { useTranslation } from "react-i18next"
import React, { useState, useEffect } from "react"
import { Navigate, Outlet, useParams, useLocation } from "react-router-dom"
import PortalNotFound from "../public/PortalNotFound"
import PortalFooter from "./PortalFooter"
import Navbar from "./Navbar"
import RouteAnnouncer from "./RouteAnnouncer"
import AIChatWidget from "./AIChatWidget"
import TestModeBanner from "../public/TestModeBanner"
import { useAuthStore } from "../../store/authStore"
import { isOutsideOwnOrganization, toOwnOrganizationPath } from "../../utils/roles"

function getPublicHomePath(user) {
  if (user?.organization_slug) {
    return `/${user.organization_slug}`;
  }
  return "/";
}

/**
 * @param {object} props
 * @param {boolean} [props.requireOrg] – When true (under /:orgSlug/*), block access only when the
 *   slug is missing. Unauthenticated users with a valid slug are allowed through as anonymous visitors.
 *   Signed-in members of another organization are moved to the same page under their own slug.
 */
const PublicLayout = ({ requireOrg = false }) => {
  const { user, isAuthenticated } = useAuthStore();
  const { orgSlug } = useParams();
  // Called before any early return: a hook after a conditional return changes
  // the hook order between renders.
  const location = useLocation();
  const { t } = useTranslation("common");

  // Signed in to one organization but on another's URL. Applies to every
  // /:orgSlug page, not only requireOrg ones.
  const onForeignOrganization = isAuthenticated && isOutsideOwnOrganization(user, orgSlug);

  const [isValidating, setIsValidating] = useState(false);
  const [orgExists, setOrgExists] = useState(null); // null = unknown, true = exists, false = not found
  const [currentCheckedSlug, setCurrentCheckedSlug] = useState("");

  useEffect(() => {
    // Looked up for a signed-in user on another organization's address too:
    // only a real one sends them to their own (XPAI-91).
    if (!orgSlug) {
      setOrgExists(null);
      return;
    }

    if (orgSlug === currentCheckedSlug) {
      return;
    }

    const checkOrgSlug = async () => {
      setIsValidating(true);
      try {
        const apiUrl = import.meta.env.VITE_API_URL;
        const res = await fetch(`${apiUrl}/organizations/by-slug/${orgSlug}`, {
          headers: {
            'accept': 'application/json'
          }
        });

        if (res.ok) {
          setOrgExists(true);
        } else {
          setOrgExists(false);
        }
      } catch (err) {
        console.error("Error validating organization slug:", err);
        setOrgExists(false);
      } finally {
        setIsValidating(false);
        setCurrentCheckedSlug(orgSlug);
      }
    };

    checkOrgSlug();
  }, [orgSlug, currentCheckedSlug]);

  // Another organization's address: once it's known to exist, the same page
  // under the user's own slug. An unknown one falls through to the "not
  // found" page below, never to the user's own tenant (XPAI-91). Placed after
  // every hook so the hook order is the same on every render.
  const slugChecked = currentCheckedSlug === orgSlug && !isValidating;
  if (onForeignOrganization && slugChecked && orgExists) {
    return <Navigate to={toOwnOrganizationPath(location, user)} replace />;
  }

  if (isValidating || (onForeignOrganization && !slugChecked)) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-4 font-sans">
        <div className="w-12 h-12 border-4 border-line border-t-accent rounded-full animate-spin mb-4" />
        <p className="text-ink-muted text-sm font-medium tracking-wide animate-pulse">
          {t("layout.validatingOrg")}
        </p>
      </div>
    );
  }

  // An unknown organization gets the same page as an unknown portal address
  // (XPAI-226 AC4), not a sign-in form that hints at what exists.
  const unknownOrganization = Boolean(orgSlug) && orgExists === false;

  if (requireOrg) {
    // No slug at all – there's nothing to show
    if (!orgSlug || orgSlug === "undefined") {
      return <Navigate to={getPublicHomePath(user)} replace />;
    }
    // Unauthenticated users (or anonymous reporters) with a valid slug are allowed through
  } else {
    // If we are at root "/" but logged in, redirect to org home
    if (!orgSlug && isAuthenticated && user?.organization_slug) {
      return <Navigate to={`/${user.organization_slug}`} replace />;
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main-content" className="skip-link">{t("layout.skipToMain")}</a>
      <Navbar />
      {orgSlug && !unknownOrganization && <TestModeBanner orgSlug={orgSlug} />}
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <RouteAnnouncer />
        {unknownOrganization ? <PortalNotFound /> : <Outlet />}
      </main>
      {orgSlug && !unknownOrganization && <AIChatWidget />}
      <PortalFooter />
    </div>
  )
}

export default PublicLayout;
