// src/components/public/TestModeBanner.jsx
//
// Shown on the tenant's public pages while this tab came in through the
// tenant's test link (/<slug>?test=<token>, XPAI-213): reports started here
// are test cases, routed and emailed like real ones but left out of every
// statistic. "Leave test mode" drops the token, so the next report is real.
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { usePortalStore } from '../../store/portalStore';
import { useAuthStore } from '../../store/authStore';
import { isPortalHome } from '../../utils/navigation';

const TestModeBanner = ({ orgSlug }) => {
  const { t } = useTranslation('public');
  const tenant = usePortalStore((s) => s.tenant);
  const testToken = usePortalStore((s) => s.testToken);
  const clearTest = usePortalStore((s) => s.clearTest);
  const userSlug = useAuthStore((s) => s.user?.organization_slug);
  const { orgSlug: paramSlug, entitySlug } = useParams();
  const { pathname } = useLocation();
  if (!testToken || !orgSlug || tenant !== orgSlug) return null;
  // On the portal home the header is fixed over the page, so the banner sits
  // just under it and scrolls away with the page; elsewhere it follows the
  // sticky header in the normal flow.
  const underFixedHeader = isPortalHome(pathname, userSlug ?? paramSlug, entitySlug);
  return (
    <div
      role="status"
      className={`border-b border-warning-line bg-warning-soft ${underFixedHeader ? 'absolute inset-x-0 top-16 z-98' : ''}`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm text-warning-fg sm:px-6">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <strong className="font-semibold">{t('testMode.title')}</strong> {t('testMode.body')}
        </p>
        <button
          type="button"
          onClick={clearTest}
          className="min-h-6 rounded font-medium underline underline-offset-4 hover:no-underline"
        >
          {t('testMode.leave')}
        </button>
      </div>
    </div>
  );
};

export default TestModeBanner;
