// XPAI-111, XPAI-229: a navigation's request to focus the hidden page heading
// is used once. It must not come back when that heading reappears later on
// the same page (the report form moving on to "Attach supporting files").
import { describe, it, expect } from 'vitest';
import { createFocusRequest } from '../focusRequest';

describe('createFocusRequest', () => {
  it('is used once, when the target exists', () => {
    const r = createFocusRequest();
    r.request();
    expect(r.take(false)).toBe(false); // heading not rendered yet: still owed
    expect(r.take(true)).toBe(true);
    // The heading goes away and comes back on a later step: no second focus.
    expect(r.take(true)).toBe(false);
  });

  it('owes nothing without a navigation asking', () => {
    expect(createFocusRequest().take(true)).toBe(false);
  });

  it('drops a request a newer navigation replaced', () => {
    const r = createFocusRequest();
    r.request();
    r.cancel();
    expect(r.take(true)).toBe(false);
  });
});
