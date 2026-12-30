import { describe, it, expect } from 'vitest';
import { bulkPendingKey } from '../pendingBulk';
import en from '../../locales/en/hierarchy.json';
import ar from '../../locales/ar/hierarchy.json';

const at = (dict, key) => key.split('.').reduce((o, k) => o?.[k], dict);
const DECISIONS = [
  { create_login: true },
  { create_login: false },
  { role: 'manager' },
  { create_login: true, auth_provider: 'google.com' },
  { something_new: 1 },
];

describe('bulk approval-queue message (XPAI-255)', () => {
  it('picks words for every field the bulk controls set', () => {
    expect(DECISIONS.map(bulkPendingKey)).toEqual([
      'pending.toast.loginSet',
      'pending.toast.directorySet',
      'pending.toast.roleSet',
      'pending.toast.methodSet',
      'pending.toast.updated',
    ]);
  });

  it('has English and Arabic plurals with no raw field names', () => {
    for (const key of DECISIONS.map(bulkPendingKey)) {
      const base = key.split('.').slice(0, -1).join('.');
      const name = key.split('.').pop();
      for (const form of ['one', 'other']) expect(at(en, base)[`${name}_${form}`]).toBeTruthy();
      for (const form of ['zero', 'one', 'two', 'few', 'many', 'other']) expect(at(ar, base)[`${name}_${form}`]).toBeTruthy();
      const texts = [...Object.entries(at(en, base)), ...Object.entries(at(ar, base))]
        .filter(([k]) => k.startsWith(`${name}_`))
        .map(([, v]) => v);
      for (const text of texts) expect(text).not.toMatch(/create_login|auth_provider|staged|\brole\b:/);
    }
  });
});
