import { describe, expect, it } from 'vitest';
import { ACCESS, PERM, satisfies } from '../permissions';
import { staffNavFor } from '../navigation';
import { currentQuarter, isOwnPack, readCount, readGroup, readRatio } from '../boardPack';

describe('Board pack access', () => {
  const user = (permissions) => ({ role: 'custom', permissions });
  it('needs board_pack:manage and read-all', () => {
    expect(satisfies([PERM.boardPackManage, PERM.reportReadAll], ACCESS.boardPack)).toBe(true);
    expect(satisfies([PERM.boardPackManage], ACCESS.boardPack)).toBe(false);
    expect(satisfies([PERM.reportReadAll], ACCESS.boardPack)).toBe(false);
  });
  it('shows the nav entry only with both', () => {
    const paths = (perms) => staffNavFor(user(perms)).map((item) => item.path);
    expect(paths([PERM.boardPackManage, PERM.reportReadAll])).toContain('board-pack');
    expect(paths([PERM.reportReadAll])).not.toContain('board-pack');
  });
});

describe('reading suppressed numbers', () => {
  it('reads counts', () => {
    expect(readCount(7)).toEqual({ count: 7, hidden: false });
    expect(readCount(null)).toEqual({ count: null, hidden: true });
    expect(readCount({ count: 3 })).toEqual({ count: 3, hidden: false });
    expect(readCount({ count: null, suppressed: true })).toEqual({ count: null, hidden: true });
  });
  it('reads ratios', () => {
    expect(readRatio({ value: 0.25, suppressed: false })).toEqual({ value: 0.25, hidden: false });
    expect(readRatio({ value: null, suppressed: true })).toEqual({ value: null, hidden: true });
    expect(readRatio(0.5)).toEqual({ value: 0.5, hidden: false });
  });
  it('reads breakdowns in any shape, largest first, hidden last', () => {
    const fromItems = readGroup({ items: [{ key: 'a', count: 2 }, { key: 'b', count: null, suppressed: true }, { key: 'c', count: 9 }], total: 12 });
    expect(fromItems.map((r) => r.key)).toEqual(['c', 'a', 'b']);
    expect(fromItems[2].hidden).toBe(true);
    expect(readGroup({ web_form: 5, post: null, total: 9 }).map((r) => [r.key, r.hidden])).toEqual([
      ['web_form', false],
      ['post', true],
    ]);
    expect(readGroup(undefined)).toEqual([]);
  });
});

describe('own pack', () => {
  const me = { id: 'u1', email: 'a@x.io', full_name: 'Test Admin' };
  it('matches by id, email or name', () => {
    expect(isOwnPack({ created_by: 'u1' }, me)).toBe(true);
    expect(isOwnPack({ created_by: 'Test Admin' }, me)).toBe(true);
    expect(isOwnPack({ created_by: { id: 'u1', name: 'X' } }, me)).toBe(true);
    expect(isOwnPack({ created_by: { id: 'u2', email: 'b@x.io' } }, me)).toBe(false);
    expect(isOwnPack({ created_by: null }, me)).toBe(false);
  });
});

it('names the current quarter', () => {
  expect(currentQuarter(new Date(2026, 11, 27))).toBe('2026-Q4');
  expect(currentQuarter(new Date(2027, 0, 1))).toBe('2027-Q1');
});

it('turns unknown keys into words', async () => {
  const { humanise } = await import('../boardPack');
  expect(humanise('control_failure')).toBe('Control failure');
  expect(humanise(undefined)).toBe('');
});
