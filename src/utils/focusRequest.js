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
