// src/utils/pendingBulk.js
//
// The toast after a bulk change in the approval queue (XPAI-255). The
// backend's `message` names raw fields ("Set create_login, auth_provider on
// 1 staged person."), so the words are built here from what was sent.

/**
 * The hierarchy-namespace key for a bulk `decision` applied to `count`
 * selected people; pass `count` with it to `t()` for the plural.
 */
export const bulkPendingKey = (decision = {}) => {
  if ('auth_provider' in decision) return 'pending.toast.methodSet';
  if ('role' in decision) return 'pending.toast.roleSet';
  if (decision.create_login === true) return 'pending.toast.loginSet';
  if (decision.create_login === false) return 'pending.toast.directorySet';
  return 'pending.toast.updated';
};
