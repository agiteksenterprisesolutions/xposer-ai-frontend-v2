import { describe, it, expect } from 'vitest';
import { effectiveAi, localizeBeforeYouReport } from '../beforeYouReport';

const FILES = import.meta.glob('../../locales/*/submit.json', { eager: true, import: 'default' });
const read = (lang) => FILES[`../../locales/${lang}/submit.json`].beforeYouReport.page;
const en = read('en');
const ar = read('ar');

// The page as the API sends it, built from our English copy.
const apiPage = () => ({
  title: en.title,
  intro: en.intro,
  sections: Object.entries(en.sections).map(([key, s]) => ({ key, heading: s.heading, points: [...s.points] })),
  acknowledgement: en.acknowledgement,
  ai: { features: ['triage'] },
  content_hash: 'abc123',
});

describe('Before you report in the reporter\'s language (XPAI-229)', () => {
  it('translates every part and keeps the API\'s hash and order', () => {
    const { page, translated } = localizeBeforeYouReport(apiPage(), en, ar);
    expect(translated).toBe(true);
    expect(page.title).toBe(ar.title);
    expect(page.acknowledgement).toBe(ar.acknowledgement);
    expect(page.sections.map((s) => s.key)).toEqual(Object.keys(en.sections));
    expect(page.sections[0].points).toEqual(ar.sections.clarify_concern.points);
    expect(page.content_hash).toBe('abc123');
    expect(page.ai).toEqual({ features: ['triage'] });
  });

  it('shows the API\'s English when our English copy is out of date', () => {
    const changed = apiPage();
    changed.sections[1].points[0] = 'A reworded point.';
    const result = localizeBeforeYouReport(changed, en, ar);
    expect(result.translated).toBe(false);
    expect(result.page).toBe(changed);
  });

  it('shows English for a section it has no translation for', () => {
    const extra = apiPage();
    extra.sections.push({ key: 'external_routes', heading: 'External routes', points: ['DFSA'] });
    expect(localizeBeforeYouReport(extra, en, ar).translated).toBe(false);
  });

  it('leaves English pages alone', () => {
    expect(localizeBeforeYouReport(apiPage(), en, en).translated).toBe(false);
  });

  it('has the same sections and point counts in every language', () => {
    for (const lang of ['ar', 'ur', 'hi', 'bn', 'tl', 'ml']) {
      const own = read(lang);
      for (const [key, s] of Object.entries(en.sections)) {
        expect(own.sections[key].points.length, `${lang} ${key}`).toBe(s.points.length);
      }
    }
  });
});

describe('effectiveAi (XPAI-142)', () => {
  const ai = { features: ['intake_assistant', 'triage'], plain_form_available: true, processing_location: 'UAE and KSA' };

  it('keeps the page facts when the portal switches are unknown or on', () => {
    expect(effectiveAi(ai, null)).toBe(ai);
    expect(effectiveAi(ai, { intake_assistant: true, triage: true }).features).toEqual(['intake_assistant', 'triage']);
  });

  it('drops a feature the portal has off', () => {
    const out = effectiveAi(ai, { intake_assistant: false, triage: true });
    expect(out.features).toEqual(['triage']);
    expect(out.plain_form_available).toBe(true);
  });

  it('leaves no AI to describe or offer when the portal has it all off', () => {
    expect(effectiveAi(ai, { intake_assistant: false, triage: false })).toBeNull();
    expect(effectiveAi({ ...ai, features: ['intake_assistant'] }, { intake_assistant: false, triage: true })).toBeNull();
  });

  it('is null without page facts', () => {
    expect(effectiveAi(null, { triage: false })).toBeNull();
  });
});
