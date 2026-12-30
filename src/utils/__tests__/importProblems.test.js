import { describe, expect, it } from 'vitest';
import { sortProblems } from '../importProblems';

describe('sortProblems', () => {
  it('lists rows in order within each sheet, sheets in first-seen order', () => {
    const problems = [
      { sheet: 'People', row: 6, code: 'a' },
      { sheet: 'People', row: 7, code: 'b' },
      { sheet: 'Roles', row: 2, code: 'c' },
      { sheet: 'People', row: 3, code: 'd' },
      { row: null, code: 'file' },
    ];
    expect(sortProblems(problems).map((p) => p.code)).toEqual(['d', 'a', 'b', 'c', 'file']);
  });
  it('keeps the server order for problems on the same row', () => {
    const problems = [{ row: 4, code: 'x' }, { row: 4, code: 'y' }, { row: 2, code: 'z' }];
    expect(sortProblems(problems).map((p) => p.code)).toEqual(['z', 'x', 'y']);
  });
  it('copes with nothing', () => {
    expect(sortProblems()).toEqual([]);
  });
});
