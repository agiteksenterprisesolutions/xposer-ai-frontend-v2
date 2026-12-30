// src/components/layout/RouteAnnouncer.jsx
//
// Two things a single-page app loses compared with real page loads:
//
// 1. A page heading. Many screens show their title in a card or not at all.
//    When the main region has no <h1>, this renders a visually hidden one
//    from the page title (WCAG 1.3.1, 2.4.6), so heading navigation still
//    starts at the page's name.
// 2. The "new page" cue. On a route change (not the first load, and not a
//    query-string change such as a filter) focus moves to the page's <h1>,
//    so a screen reader reads where you are and Tab starts from the top of
//    the content (WCAG 2.4.3).
//
// Rendered as the first child of <main>.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { SITE_NAME } from '../../utils/seo';
import { createFocusRequest, routeFocus } from '../../utils/focusRequest';

const pageName = () => {
  const title = document.title || '';
  const suffix = ` | ${SITE_NAME}`;
  return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title;
};

const RouteAnnouncer = () => {
  const { pathname } = useLocation();
  const ownRef = useRef(null);
  const [name, setName] = useState('');
  const [needsOwn, setNeedsOwn] = useState(false);
  const [focusOwn, setFocusOwn] = useState(0);
  // One navigation asks for focus once. Without this, the hidden heading took
  // focus again every time it reappeared later on the same page, e.g. when
  // the report form moves on to its attachments step and its own <h1> goes
  // away, beating the step's visible heading (XPAI-111, XPAI-229).
  const [ownFocus] = useState(createFocusRequest);

  useEffect(() => {
    // Shared across remounts: a layout that showed a loading screen mounts a
    // new RouteAnnouncer, which must still move focus for the navigation.
    routeFocus.arrive(pathname);
    // Let the page render and set its title first.
    const timer = setTimeout(() => {
      const main = document.getElementById('main-content');
      const pageH1 = main && [...main.querySelectorAll('h1')].find((h) => h !== ownRef.current);
      setNeedsOwn(!pageH1);
      setName(pageName());
      if (!routeFocus.settle()) return; // first load, or already done
      // A dialog that opened on arrival keeps focus.
      if (document.activeElement?.closest('[role="dialog"]')) return;
      if (pageH1) {
        if (!pageH1.hasAttribute('tabindex')) pageH1.setAttribute('tabindex', '-1');
        // Scrolled into view if needed: the router keeps the last page's
        // scroll position, which could leave the focused heading under the
        // sticky bar or off screen (XPAI-111, WCAG 2.4.11). The root's
        // scroll-padding keeps it below the bar.
        pageH1.focus({ preventScroll: false });
      } else {
        ownFocus.request();
        setFocusOwn((n) => n + 1); // focused once it has rendered, below
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      ownFocus.cancel(); // a newer navigation decides afresh
    };
  }, [pathname, ownFocus]);

  useEffect(() => {
    if (ownFocus.take(Boolean(ownRef.current))) ownRef.current.focus({ preventScroll: true });
  }, [ownFocus, focusOwn, needsOwn, name]);

  // A page can show its own <h1> later without a route change (a step that
  // comes after "Before you report", data that loads late), or drop it. Keep
  // the hidden one only while the page has none, so there is one <h1>.
  useEffect(() => {
    const main = document.getElementById('main-content');
    if (!main) return undefined;
    let frame = 0;
    const check = () => {
      frame = 0;
      const pageH1 = [...main.querySelectorAll('h1')].find((h) => h !== ownRef.current);
      // Hand focus over if it sat on the hidden heading that is going away.
      if (pageH1 && ownRef.current && document.activeElement === ownRef.current) {
        if (!pageH1.hasAttribute('tabindex')) pageH1.setAttribute('tabindex', '-1');
        pageH1.focus({ preventScroll: true });
      }
      setNeedsOwn(!pageH1);
    };
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(check);
    });
    observer.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  // The title can arrive after the timer (data loaded later); keep it in step.
  useEffect(() => {
    const el = document.querySelector('title');
    if (!el) return undefined;
    const observer = new MutationObserver(() => setName(pageName()));
    observer.observe(el, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  if (!needsOwn || !name) return null;
  return (
    <h1 ref={ownRef} tabIndex={-1} className="sr-only">
      {name}
    </h1>
  );
};

export default RouteAnnouncer;
