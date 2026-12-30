// src/components/stats/Hidden.jsx
//
// Counts the backend hides to protect reporters (XPAI-178). A hidden count is
// `null`; it may be small, or larger but able to give a small one away, so it
// is never called "fewer than N" — only "Hidden". The same words on every
// statistics screen: SLA history, outcome statistics, Programme KPIs, HR
// checks and the Board pack.

import { Fragment } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { intlLocale } from '../../utils/locale';

/** "Hidden", in place of a number. */
export const HiddenCount = ({ className = '' }) => {
  const { t } = useTranslation('dashboards');
  return (
    <span className={`text-ink-muted ${className}`} title={t('suppression.hiddenTitle')}>
      {t('suppression.hidden')}
    </span>
  );
};

/**
 * Under a chart: the rows left out of its bars because their count is hidden,
 * "Hidden: Post, In person and Partner hotline". Labels may come from the API
 * as written, so each keeps its own direction.
 */
export const HiddenList = ({ labels, className = 'mt-2' }) => {
  const { t } = useTranslation('dashboards');
  if (!labels?.length) return null;
  const parts = new Intl.ListFormat(intlLocale(), { type: 'conjunction' }).formatToParts(labels);
  let i = 0;
  const list = parts.map((part) =>
    part.type === 'element' ? (
      <bdi key={`e${i++}`} dir="auto">
        {part.value}
      </bdi>
    ) : (
      <Fragment key={`l${i++}`}>{part.value}</Fragment>
    ),
  );
  return (
    <p className={`text-xs text-ink-muted ${className}`}>
      <Trans t={t} i18nKey="suppression.hiddenList" components={{ list: <span>{list}</span> }} />
    </p>
  );
};
