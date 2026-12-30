// src/utils/focusRequest.js
//
// A request to move focus that is used at most once. RouteAnnouncer asks to
// focus its hidden page heading after a navigation; the request must not
// come back each time that heading reappears later on the same page, or it
// takes focus from where the page put it, such as the report form's
// "Attach supporting files" heading (XPAI-111, XPAI-229).

export const createFocusRequest = () => {
  let pending = false;
  return {
    /** A navigation wants focus moved once the target exists. */
    request() {
      pending = true;
    },
    /** A newer navigation or teardown: nothing is owed any more. */
    cancel() {
      pending = false;
    },
    /** True once per request, and only when the target is there to take it. */
    take(targetReady) {
      if (!pending || !targetReady) return false;
      pending = false;
      return true;
    },
  };
};

/**
 * Whether arriving at `pathname` is a navigation that still owes focus a
 * move to the page heading. Kept for the whole app, not per component: a
 * layout that swaps in a loading screen ("Checking the organization…") or a
 * different layout unmounts RouteAnnouncer, and a fresh one must not take
 * the navigation that mounted it for the app's first load.
 *   arrive(path): call whenever a RouteAnnouncer sees a pathname.
 *   settle():     true once per navigation, when the page heading is focused.
 */
export const createRouteFocus = () => {
  let lastPath = null;
  let owed = false;
  return {
    arrive(pathname) {
      if (lastPath === null) {
        lastPath = pathname; // the document's first page: focus stays put
      } else if (pathname !== lastPath) {
        lastPath = pathname;
        owed = true;
      }
      // Same path, remounted (a loading screen, a layout swap): keep what is owed.
    },
    settle() {
      if (!owed) return false;
      owed = false;
      return true;
    },
  };
};

/** The app's one instance, shared by every layout's RouteAnnouncer. */
export const routeFocus = createRouteFocus();
