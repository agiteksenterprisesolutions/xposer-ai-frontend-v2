// src/components/layout/PortalFooter.jsx
//
// The footer of the public portal and the reporter's pages: the accessibility
// statement (XPAI-111, WCAG 2.1 AA statement page) and the legal pages. Small
// on purpose, so it never competes with "Report now".
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const PortalFooter = () => {
  const { t } = useTranslation('common');
  const { orgSlug } = useParams();
  const base = orgSlug ? `/${orgSlug}` : '';
  const links = [
    { to: `${base}/accessibility`, label: t('footer.accessibility') },
    { to: `${base}/privacy`, label: t('footer.privacy') },
    { to: `${base}/terms`, label: t('footer.terms') },
  ];

  return (
    <footer className="border-t border-line-subtle bg-canvas px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 text-sm sm:flex-row sm:justify-between">
        <p className="text-ink-subtle">{t('footer.copyright', { year: new Date().getFullYear() })}</p>
        <nav aria-label={t('footer.label')}>
          <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            {links.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className="inline-block py-1 text-ink-muted underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
};

export default PortalFooter;
