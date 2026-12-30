// src/utils/fieldDir.js
//
// The `dir` of a shared text field (XPAI-229, WCAG 1.3.2). Free text takes
// its direction from what is typed, so English typed on an Arabic page reads
// left to right with its full stop at the end, and Arabic reads right to
// left. An empty field shows its placeholder, which `dir="auto"` doesn't look
// at, so while the field is empty the direction comes from the placeholder's
// language. Passwords always read left to right, exactly as stored.
//
// Fields that aren't free text (dates, numbers, selects …) are left alone:
// undefined means "inherit the page's direction".
import { contentLang } from './contentLang';

const FREE_TEXT = new Set(['text', 'search']);

/**
 * @param {object} field
 * @param {string} [field.type]        the input's type; ignored for a textarea
 * @param {boolean} [field.textarea]   true for a <textarea>
 * @param {string} [field.dir]         what the caller asked for; wins unless "auto"
 * @param {boolean} field.empty        nothing typed yet
 * @param {string} [field.placeholder]
 * @returns {'ltr'|'rtl'|'auto'|undefined}
 */
export const fieldDir = ({ type, textarea = false, dir, empty, placeholder }) => {
  if (dir && dir !== 'auto') return dir;
  if (!textarea && type === 'password') return 'ltr';
  const free = textarea || !type || FREE_TEXT.has(type);
  if (!free) return dir;
  if (empty) {
    const hint = typeof placeholder === 'string' ? placeholder.trim() : '';
    // No placeholder: the caret starts on the page's side.
    if (!hint) return dir;
    return contentLang(hint) === 'ar' ? 'rtl' : 'ltr';
  }
  return 'auto';
};

/** Whether a field's current value counts as empty. */
export const isEmptyValue = (value) => value === undefined || value === null || String(value) === '';
