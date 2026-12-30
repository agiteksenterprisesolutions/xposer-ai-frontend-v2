import { describe, it, expect } from 'vitest';
import { fieldDir } from '../fieldDir';

describe('fieldDir (XPAI-229)', () => {
  it('keeps what the caller asked for', () => {
    expect(fieldDir({ type: 'text', dir: 'ltr', empty: false })).toBe('ltr');
  });
  it('reads passwords left to right', () => {
    expect(fieldDir({ type: 'password', empty: true })).toBe('ltr');
  });
  it('follows typed text', () => {
    expect(fieldDir({ type: 'text', empty: false })).toBe('auto');
    expect(fieldDir({ textarea: true, empty: false })).toBe('auto');
  });
  it('follows the placeholder language while empty', () => {
    expect(fieldDir({ type: 'text', empty: true, placeholder: 'If yes, what was the earlier reference?' })).toBe('ltr');
    expect(fieldDir({ textarea: true, empty: true, placeholder: 'اكتب التفاصيل' })).toBe('rtl');
  });
  it('inherits the page direction when empty without a placeholder', () => {
    expect(fieldDir({ type: 'text', empty: true })).toBeUndefined();
    expect(fieldDir({ type: 'text', dir: 'auto', empty: true, placeholder: ' ' })).toBe('auto');
  });
  it('leaves dates, numbers and emails alone', () => {
    for (const type of ['date', 'number', 'email', 'tel', 'datetime-local']) expect(fieldDir({ type, empty: false })).toBeUndefined();
  });
});
