// XPAI-111, XPAI-229: a navigation's request to focus the hidden page heading
// is used once. It must not come back when that heading reappears later on
// the same page (the report form moving on to "Attach supporting files").
import { describe, it, expect } from 'vitest';
import { createFocusRequest, createRouteFocus } from '../focusRequest';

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

// A layout that shows "Checking the organization…" unmounts RouteAnnouncer;
// the one mounted after it must still treat the navigation as one.
describe('createRouteFocus', () => {
  it('moves nothing on the first page the document loads', () => {
    const r = createRouteFocus();
    r.arrive('/acme');
    expect(r.settle()).toBe(false);
  });

  it('owes one focus move per navigation', () => {
    const r = createRouteFocus();
    r.arrive('/acme');
    r.arrive('/acme/track-report');
    expect(r.settle()).toBe(true);
    expect(r.settle()).toBe(false);
  });

  it('keeps a navigation owed across a remount on the same page', () => {
    const r = createRouteFocus();
    r.arrive('/acme');
    r.arrive('/acme/submit-anonymous'); // navigation, then a loading screen
    r.arrive('/acme/submit-anonymous'); // the remounted announcer
    expect(r.settle()).toBe(true);
  });

  it('moves nothing when a page remounts without navigating', () => {
    const r = createRouteFocus();
    r.arrive('/acme');
    r.arrive('/acme/track-report');
    r.settle();
    r.arrive('/acme/track-report'); // a layout swap or a retried lookup
    expect(r.settle()).toBe(false);
  });

  it('treats a navigation during the first loading screen as one', () => {
    const r = createRouteFocus();
    r.arrive('/acme'); // unmounted before it settled
    r.arrive('/acme/track-report');
    expect(r.settle()).toBe(true);
  });
});
