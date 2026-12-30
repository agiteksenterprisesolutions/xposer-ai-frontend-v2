import { describe, expect, it } from 'vitest';
import { dayToDate, periodDays } from '../quarters';

describe('periodDays', () => {
  it('uses first_day and last_day when the API sends them', () => {
    expect(periodDays({ start: '2026-12-01T00:00:00Z', end: '2026-12-21T00:00:00Z', first_day: '2026-12-01', last_day: '2026-12-20' }))
      .toEqual({ first: '2026-12-01', last: '2026-12-20' });
  });
  it('takes the day before an exclusive end (UTC)', () => {
    expect(periodDays({ start: '2026-12-01T00:00:00Z', end: '2026-12-21T00:00:00Z' })).toEqual({ first: '2026-12-01', last: '2026-12-20' });
  });
  it('reads the days in the organization timezone', () => {
    // Midnight in Dubai (UTC+4) is 20:00 UTC the day before.
    expect(periodDays({ start: '2026-11-30T20:00:00Z', end: '2026-12-20T20:00:00Z', timezone: 'Asia/Dubai' }))
      .toEqual({ first: '2026-12-01', last: '2026-12-20' });
  });
  it('is empty without a period', () => {
    expect(periodDays(null)).toEqual({ first: null, last: null });
  });
});

describe('dayToDate', () => {
  it('keeps the calendar day in local time', () => {
    const d = dayToDate('2026-12-20');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 20]);
  });
  it('is null for anything else', () => {
    expect(dayToDate('2026-12-20T00:00:00Z')).toBeNull();
    expect(dayToDate(null)).toBeNull();
  });
});
