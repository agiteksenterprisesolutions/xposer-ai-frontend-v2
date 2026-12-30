import { describe, expect, it } from 'vitest';
import { ALL_LANGUAGES, REPORTER_NAMESPACES, releasedCodes } from '../../i18n/languages';
import { testedVoiceCodes, VOICE_LANGUAGE_OPTIONS, normalizeLanguageCode } from '../languages';
import { intlLocale, isRtl } from '../locale';

describe('interface languages (XPAI-112)', () => {
  it('lists the seven text languages, English and Arabic in full', () => {
    expect(ALL_LANGUAGES.map((l) => l.code)).toEqual(['en', 'ar', 'ur', 'hi', 'bn', 'tl', 'ml']);
    expect(ALL_LANGUAGES.filter((l) => l.full).map((l) => l.code)).toEqual(['en', 'ar']);
    expect(ALL_LANGUAGES.filter((l) => l.dir === 'rtl').map((l) => l.code)).toEqual(['ar', 'ur']);
    expect(REPORTER_NAMESPACES).toContain('submit');
  });

  it('offers the tested languages when nothing is configured, every one with "all"', () => {
    expect(releasedCodes(undefined)).toEqual(['en', 'ar']);
    expect(releasedCodes('')).toEqual(['en', 'ar']);
    expect(releasedCodes('all')).toEqual(['en', 'ar', 'ur', 'hi', 'bn', 'tl', 'ml']);
  });

  it('offers only released languages, always English, in list order', () => {
    expect(releasedCodes('ur, AR')).toEqual(['en', 'ar', 'ur']);
    expect(releasedCodes('ar')).toEqual(['en', 'ar']);
    expect(releasedCodes('xx')).toEqual(['en']);
  });
});

describe('voice languages (XPAI-112)', () => {
  it('offers only English and Arabic by default, without auto-detect', () => {
    expect(testedVoiceCodes(undefined)).toEqual(['en', 'ar']);
    expect(VOICE_LANGUAGE_OPTIONS.map((l) => l.code)).toEqual(['en', 'ar']);
    expect(normalizeLanguageCode('auto')).toBeNull();
    expect(normalizeLanguageCode('ur-PK')).toBeNull();
    expect(normalizeLanguageCode('ar-AE')).toBe('ar');
  });

  it('can be widened to more of the agent languages', () => {
    expect(testedVoiceCodes('en,ar,ur,xx')).toEqual(['en', 'ar', 'ur']);
  });
});

describe('formatting locale', () => {
  it('uses Western digits and Filipino for Tagalog', () => {
    expect(intlLocale('ar')).toBe('ar-u-nu-latn');
    expect(intlLocale('bn')).toBe('bn-u-nu-latn');
    expect(intlLocale('tl')).toBe('fil');
    expect(intlLocale('en')).toBe('en-US');
  });

  it('treats Arabic and Urdu as right to left', () => {
    expect(isRtl('ur')).toBe(true);
    expect(isRtl('ar')).toBe(true);
    expect(isRtl('hi')).toBe(false);
  });
});

describe('offered languages as text (XPAI-112)', () => {
  it('names the languages in the reader\'s language', async () => {
    const { languageList } = await import('../locale');
    expect(languageList(['en', 'ar'], 'en')).toBe('English and Arabic');
    expect(languageList(['en', 'ar', 'ur'], 'en')).toBe('English, Arabic, and Urdu');
    expect(languageList(['en', 'ar'], 'ar')).toBe('الإنجليزية والعربية');
    expect(languageList(['en', 'tl'], 'en')).toBe('English and Tagalog');
  });
});
