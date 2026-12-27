// src/utils/operational.js
//
// The operational dashboard's groups (XPAI-175) and the case-list filters
// they open. Every group item from GET /reports/stats/operational carries a
// `query` (GET /reports parameters) that lists exactly its `count` cases;
// these helpers turn that into an All reports address and label each value.
//
// Labels are read at call time so they follow a language change. A value we
// don't know keeps the server's own label.
import i18n from '../i18n';
import { CONFIDENTIALITY_TIERS } from './reportTypes';

/** The case-list filters the dashboard can set, beyond the older ones. */
export const OPS_FILTERS = ['open', 'tier', 'entity_code', 'channel', 'sla_risk', 'age', 'start_date', 'end_date'];

/** The channels staff can log a report from by hand (XPAI-119, MANUAL_ENTRY.md §5). */
export const MANUAL_CHANNELS = ['post', 'in_person', 'human_phone', 'partner_hotline'];

const KNOWN = {
  channel: ['web_form', 'ai_assistant', 'post', 'in_person', 'human_phone', 'partner_hotline'],
  sla_risk: ['breached', 'due_soon', 'on_track', 'no_deadline'],
  age: ['0-7', '8-30', '31-90', '90+'],
};

/** The label for one value of a filter, in the interface language. */
export const opsValueLabel = (field, key, fallback = null) => {
  if (field === 'status') return i18n.t(`common:reportStatus.${key}`, { defaultValue: fallback || key });
  if (field === 'tier') return CONFIDENTIALITY_TIERS.find((o) => o.value === key)?.label || fallback || key;
  if (field === 'entity_code' && key === '__none__') return i18n.t('cases:ops.noEntity');
  if (KNOWN[field]?.includes(key)) return i18n.t(`cases:ops.${field}.${key}`);
  return fallback || key;
};

/**
 * An API `query` as an All reports address: is_test becomes `test` (the
 * list's own name for it), and labels the list can't look up travel along
 * for its chips (`entity`, `assignee`).
 */
export const listSearchFor = (query = {}, extra = {}) => {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    params.set(key === 'is_test' ? 'test' : key, String(value));
  });
  Object.entries(extra).forEach(([key, value]) => value && params.set(key, value));
  return params.toString();
};
