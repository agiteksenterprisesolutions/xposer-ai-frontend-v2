// The report password goes in the X-Report-Password header, never in the URL
// (XPAI-228): URLs end up in server and proxy logs and in browser history.
// Signed-in reporters and staff send no password at all.
export const REPORT_PASSWORD_HEADER = 'X-Report-Password';

export function withReportPassword(password, config = {}) {
  if (!password) return config;
  return { ...config, headers: { ...(config.headers || {}), [REPORT_PASSWORD_HEADER]: password } };
}
