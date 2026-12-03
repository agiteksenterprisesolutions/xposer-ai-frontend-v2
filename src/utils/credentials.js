// src/utils/credentials.js
//
// An anonymous reporter's report number and password are their only way back
// into their case. Nothing can show or reset the password afterwards, not
// even an admin (XPAI-124), so the screens that show them offer a copy and a
// plain-text file to keep.
import i18n from '../i18n';
import { intlLocale } from './locale';

/** Where a reporter tracks a report, with the organization's slug when known. */
export const trackUrlFor = (orgSlug) => `${window.location.origin}${orgSlug ? `/${orgSlug}` : ''}/track-report`;

/**
 * Saves `report_<number>_credentials.txt`. Without a password (a report filed
 * under an account) the file says so instead.
 */
export const downloadCredentialsFile = ({ reportNumber, password = null, orgSlug = null }) => {
  const values = { number: reportNumber, password, trackUrl: trackUrlFor(orgSlug), date: new Date().toLocaleString(intlLocale()) };
  const content = password
    ? i18n.t('anonymous.file.withPassword', { ns: 'submit', ...values })
    : i18n.t('anonymous.file.account', { ns: 'submit', ...values });
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `report_${reportNumber}_credentials.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
