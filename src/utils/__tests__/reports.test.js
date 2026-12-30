import { describe, expect, it } from 'vitest';
import { reportDate } from '../reports';

describe('reportDate', () => {
  it('uses the received date of a logged report, not when it was typed in', () => {
    expect(reportDate({ submitted_at: '2026-12-25T00:00:00Z', created_at: '2026-12-28T10:35:00Z' })).toBe('2026-12-25T00:00:00Z');
  });
  it('falls back to created_at for older records', () => {
    expect(reportDate({ created_at: '2026-12-28T10:35:00Z' })).toBe('2026-12-28T10:35:00Z');
  });
  it('is null when there is no date', () => {
    expect(reportDate(null)).toBeNull();
    expect(reportDate({})).toBeNull();
  });
});
