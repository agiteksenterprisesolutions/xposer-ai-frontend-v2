// src/components/public/PortalNotFound.jsx
//
// The one "this reporting page doesn't exist" screen (XPAI-226 AC4): an
// unknown organization, an unknown or switched-off entity address and an
// expired one all look the same, so the page reveals nothing about which.
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const PortalNotFound = ({ rateLimited = false }) => {
  const { t } = useTranslation('public');
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6 pt-24">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold text-ink mb-3">
          {rateLimited ? t('portal.rateLimitedTitle') : t('portal.notFoundTitle')}
        </h1>
        <p className="text-ink-muted mb-6">{rateLimited ? t('portal.rateLimitedBody') : t('portal.notFoundBody')}</p>
        {!rateLimited && (
          <Link to="/" className="font-medium text-link hover:underline">{t('portal.backHome')}</Link>
        )}
      </div>
    </div>
  );
};

export default PortalNotFound;
