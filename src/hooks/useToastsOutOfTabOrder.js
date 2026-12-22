// src/hooks/useToastsOutOfTabOrder.js
//
// react-toastify makes every toast a tabIndex=0 <div> (and its close button a
// tab stop). Toasts here are short status messages that close on their own and
// are read out through the container's live region, so as tab stops they only
// put empty stops between the user and the form (XPAI-111, WCAG 2.4.3).
// The library has no option for this, so they are taken out as they appear.
import { useEffect } from 'react';

const SELECTOR = '.Toastify__toast[tabindex="0"], .Toastify__close-button:not([tabindex])';

const untab = (root) => root.querySelectorAll?.(SELECTOR).forEach((el) => el.setAttribute('tabindex', '-1'));

export function useToastsOutOfTabOrder() {
  useEffect(() => {
    // ToastContainer is mounted by the time App's effects run.
    const root = document.querySelector('.Toastify') || document.body;
    untab(root);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          if (node.matches?.(SELECTOR)) node.setAttribute('tabindex', '-1');
          untab(node);
        });
        if (record.type === 'attributes' && record.target.matches?.(SELECTOR)) record.target.setAttribute('tabindex', '-1');
      }
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['tabindex'] });
    return () => observer.disconnect();
  }, []);
}

export default useToastsOutOfTabOrder;
