// src/pages/public/Accessibility.jsx
//
// The accessibility statement (XPAI-111, AC5), linked from the portal footer.
// What we aim for, how we check it, what we know falls short, other ways to
// report, and how to tell us about a problem. Keep it true: change it when
// the testing or the known limits change, and update the review date.
import { Trans, useTranslation } from 'react-i18next';
import useSEO from '../../hooks/useSEO';
import { SUPPORT_EMAIL } from '../../utils/constants';
import { intlLocale } from '../../utils/locale';

// When this statement was last checked against the app.
const REVIEWED = '2026-12-15';

const Section = ({ title, children }) => (
  <section className="space-y-3">
    <h2 className="text-lg font-semibold text-ink">{title}</h2>
    {children}
  </section>
);

const List = ({ items }) => (
  <ul className="list-disc space-y-2 ps-5 text-ink-muted">
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);

const Accessibility = () => {
  const { t, i18n } = useTranslation('public');
  useSEO({ title: t('accessibility.seoTitle'), description: t('accessibility.intro') });
  const reviewed = new Intl.DateTimeFormat(intlLocale(i18n.language), {
    dateStyle: 'long',
  }).format(new Date(`${REVIEWED}T12:00:00`));
  const list = (key) => t(key, { returnObjects: true });

  return (
    <div className="bg-canvas px-4 py-12 sm:px-6 lg:px-8">
      <article className="mx-auto max-w-3xl space-y-8 leading-relaxed">
        <header className="space-y-3">
          <h1 className="text-3xl font-bold tracking-[-0.02em] text-ink">{t('accessibility.title')}</h1>
          <p className="text-ink-muted">{t('accessibility.intro')}</p>
        </header>

        <Section title={t('accessibility.standard.title')}>
          <p className="text-ink-muted">{t('accessibility.standard.body')}</p>
        </Section>

        <Section title={t('accessibility.canDo.title')}>
          <List items={list('accessibility.canDo.items')} />
        </Section>

        <Section title={t('accessibility.testing.title')}>
          <p className="text-ink-muted">{t('accessibility.testing.body')}</p>
        </Section>

        <Section title={t('accessibility.limits.title')}>
          <List items={list('accessibility.limits.items')} />
        </Section>

        <Section title={t('accessibility.otherWays.title')}>
          <p className="text-ink-muted">{t('accessibility.otherWays.body')}</p>
        </Section>

        <Section title={t('accessibility.feedback.title')}>
          <p className="text-ink-muted">
            <Trans
              t={t}
              i18nKey="accessibility.feedback.body"
              values={{ email: SUPPORT_EMAIL }}
              components={{ lnk: <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-link underline" dir="ltr" /> }}
            />
          </p>
          <p className="text-ink-muted">{t('accessibility.feedback.privacy')}</p>
        </Section>

        <p className="border-t border-line-subtle pt-6 text-sm text-ink-subtle">
          {t('accessibility.reviewed', { date: reviewed })}
        </p>
      </article>
    </div>
  );
};

export default Accessibility;
