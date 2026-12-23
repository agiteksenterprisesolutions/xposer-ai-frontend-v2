// src/utils/approval.js
//
// A protected settings save (XPAI-212) answers 202 `approval_required`: the
// change is held as a change request and NOT applied. The axios client turns
// that answer into a rejected promise carrying this error, so no screen can
// mistake it for a save and show the new value as saved. Screens check
// `isApprovalRequired(err)` in their catch, put the old value back and leave
// the message to the toast the client already showed.

export class ApprovalRequiredError extends Error {
  constructor(response) {
    const data = response?.data || {};
    super(data.message || 'This change needs a second person’s approval.');
    this.name = 'ApprovalRequiredError';
    this.approvalRequired = true;
    this.changeRequest = data.change_request || null;
    this.status = response?.status ?? 202;
  }
}

/** True for a save that was held for approval rather than applied or refused. */
export const isApprovalRequired = (error) => Boolean(error?.approvalRequired);

/** True for the 202 answer itself, before it is turned into an error. */
export const isApprovalResponse = (response) =>
  response?.status === 202 && response?.data?.code === 'approval_required';
