// src/utils/changeRequests.js
//
// Labels for change requests (XPAI-212). The server sends an English `label`;
// the kind is translated here, the server's label being the fallback for a
// kind this app doesn't know yet. `target_label` is a name someone wrote (a
// rule, report type or entity), shown as written and isolated.
import i18n from '../i18n';
import { isolate } from './contentLang';
import { CONFIDENTIALITY_TIERS } from './reportTypes';

/** "Routing rule: Fraud to Compliance", in the interface language. */
export const changeKindLabel = (cr) => {
  const kind = i18n.t(`changeRequests.kind.${cr?.kind}`, { ns: 'admin', defaultValue: cr?.label || cr?.kind || '' });
  return cr?.target_label ? i18n.t('changeRequests.kindWithTarget', { ns: 'admin', kind, target: isolate(cr.target_label) }) : kind;
};

/** Every field named in a request's before/after, in a stable order. */
export const changedFields = (cr) => [...new Set([...Object.keys(cr?.before || {}), ...Object.keys(cr?.after || {})])];

/** A before/after value as text: tiers named, lists joined, objects as compact JSON. */
export const showValue = (value, field = '') => {
  if (value === null || value === undefined || value === '') return '—';
  if (/tier$/.test(field) && typeof value === 'string') {
    return CONFIDENTIALITY_TIERS.find((tier) => tier.value === value)?.label || value;
  }
  if (typeof value === 'boolean') return i18n.t(value ? 'changeRequests.on' : 'changeRequests.off', { ns: 'admin' });
  if (Array.isArray(value)) return value.length ? value.map(showValue).join(', ') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/** A field name from before/after, translated where known, else made readable. */
export const fieldLabel = (key) =>
  i18n.t(`changeRequests.field.${key}`, {
    ns: 'admin',
    defaultValue: String(key).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
  });
