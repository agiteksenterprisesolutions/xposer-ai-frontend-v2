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

  it('offers every language when nothing is configured', () => {
    expect(releasedCodes(undefined)).toEqual(['en', 'ar', 'ur', 'hi', 'bn', 'tl', 'ml']);
    expect(releasedCodes('')).toEqual(['en', 'ar', 'ur', 'hi', 'bn', 'tl', 'ml']);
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
