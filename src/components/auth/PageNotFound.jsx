import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileQuestion } from 'lucide-react';
import Button from '../ui/Button';
import { useAuthStore } from '../../store/authStore';
import { getHomePath } from '../../utils/navigation';

/**
 * Shown for an address inside the staff or reporter area that matches no page
 * (XPAI-49): a mistyped link, or a page that moved. It sits inside the area's
 * layout, so the sidebar still works. A page that exists but needs a
 * permission the user lacks shows NoAccess instead.
 */
const PageNotFound = () => {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const home = getHomePath(user);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-sunken">
        <FileQuestion className="h-6 w-6 text-ink-muted" aria-hidden="true" />
      </div>
      <h1 className="text-lg font-semibold text-ink">{t('access.notFoundTitle')}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t('access.notFoundBody')}</p>
      {home && (
        <div className="mt-6">
          <Button variant="secondary" onClick={() => navigate(home, { replace: true })}>
            {t('access.goToDashboard')}
          </Button>
        </div>
      )}
    </div>
  );
};

export default PageNotFound;
