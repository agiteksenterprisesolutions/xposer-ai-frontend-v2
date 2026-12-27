import { describe, expect, it } from 'vitest';
import { appStartPath } from '../useAppManifest';

describe('appStartPath (where the installed app opens, XPAI-110)', () => {
  it('opens on the portal it was installed from', () => {
    expect(appStartPath('v2-test')).toBe('/v2-test');
    expect(appStartPath('acme', '/insurance')).toBe('/acme/insurance');
    expect(appStartPath('acme', '/staff/dashboard')).toBe('/acme/staff/dashboard');
  });

  it('falls back to the site root without a usable portal', () => {
    expect(appStartPath(undefined)).toBe('/');
    expect(appStartPath('')).toBe('/');
    expect(appStartPath('undefined/../x')).toBe('/');
    expect(appStartPath('https://evil.example')).toBe('/');
  });
});
