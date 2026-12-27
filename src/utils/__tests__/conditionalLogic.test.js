// Show/hide rules for report type sections and questions (XPAI-119).
import { describe, expect, it } from 'vitest';
import { evaluateConditionalLogic, evaluateRule, isShown } from '../conditionalLogic';

const rule = (operator, extra = {}) => ({ when_question: 'q', operator, ...extra });

describe('evaluateRule', () => {
  it('compares equals loosely, so a number answer matches a string value', () => {
    expect(evaluateRule(rule('equals', { value: '3' }), { q: 3 })).toBe(true);
    expect(evaluateRule(rule('not_equals', { value: 'a' }), { q: 'b' })).toBe(true);
  });

  it('matches text case-insensitively', () => {
    expect(evaluateRule(rule('contains', { value: 'FRAUD' }), { q: 'possible fraud here' })).toBe(true);
    expect(evaluateRule(rule('starts_with', { value: 'pos' }), { q: 'Possible' })).toBe(true);
    expect(evaluateRule(rule('ends_with', { value: 'X' }), { q: 'abc' })).toBe(false);
    expect(evaluateRule(rule('not_contains', { value: 'x' }), { q: undefined })).toBe(true);
  });

  it('handles one-of with single and multiple answers', () => {
    const r = rule('is_one_of', { values: ['a', 'b'] });
    expect(evaluateRule(r, { q: 'a' })).toBe(true);
    expect(evaluateRule(r, { q: ['c', 'b'] })).toBe(true);
    expect(evaluateRule(r, { q: 'c' })).toBe(false);
    expect(evaluateRule(rule('not_in', { values: ['a'] }), { q: ['b'] })).toBe(true);
  });

  it('treats empty strings and empty lists as empty', () => {
    expect(evaluateRule(rule('is_empty'), { q: '' })).toBe(true);
    expect(evaluateRule(rule('is_empty'), { q: [] })).toBe(true);
    expect(evaluateRule(rule('is_not_empty'), { q: ['x'] })).toBe(true);
    expect(evaluateRule(rule('is_not_empty'), {})).toBe(false);
  });

  it('compares numbers', () => {
    expect(evaluateRule(rule('greater_than', { value: 10 }), { q: '11' })).toBe(true);
    expect(evaluateRule(rule('less_than', { value: 10 }), { q: 11 })).toBe(false);
  });

  it('never hides anything for an unknown operator', () => {
    expect(evaluateRule(rule('sounds_like', { value: 'x' }), { q: 'y' })).toBe(true);
  });
});

describe('evaluateConditionalLogic and isShown', () => {
  const logic = (logic_type, condition_type) => ({
    logic_type,
    rules: [
      { when_question: 'a', operator: 'equals', value: 'yes', condition_type },
      { when_question: 'b', operator: 'equals', value: 'yes' },
    ],
  });

  it('needs every rule for "and" and any rule for "or"', () => {
    expect(evaluateConditionalLogic(logic('and'), { a: 'yes', b: 'no' })).toBe(false);
    expect(evaluateConditionalLogic(logic('or'), { a: 'yes', b: 'no' })).toBe(true);
  });

  it('shows an item without rules', () => {
    expect(isShown({ name: 'x' }, {})).toBe(true);
    expect(isShown({ conditional_logic: { rules: [] } }, {})).toBe(true);
  });

  it('shows on a match for "show" and hides on a match for "skip"', () => {
    expect(isShown({ conditional_logic: logic('and', 'show') }, { a: 'yes', b: 'yes' })).toBe(true);
    expect(isShown({ conditional_logic: logic('and', 'show') }, { a: 'no', b: 'yes' })).toBe(false);
    expect(isShown({ conditional_logic: logic('and', 'skip') }, { a: 'yes', b: 'yes' })).toBe(false);
    expect(isShown({ conditional_logic: logic('and', 'skip') }, { a: 'no', b: 'yes' })).toBe(true);
  });
});
