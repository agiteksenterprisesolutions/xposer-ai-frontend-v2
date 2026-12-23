// src/utils/roleHolders.js
//
// Role holders and holiday cover (XPAI-151, docs ROLE_HOLDERS.md).

const countOf = (value) => (Array.isArray(value) ? value.length : Number(value) || 0);

/**
 * `reassigned_cases` from a role change or deactivation, as counts:
 * { reassigned, unassigned, kept }, or null when no case was touched.
 */
export const movedCases = (value) => {
  if (!value || typeof value !== 'object') return null;
  const counts = { reassigned: countOf(value.reassigned), unassigned: countOf(value.unassigned), kept: countOf(value.kept) };
  return counts.reassigned || counts.unassigned || counts.kept ? counts : null;
};

// Error codes from /delegations with their own wording (people ns, cover.errors.*).
export const COVER_ERRORS = [
  'admin_only',
  'unknown_person',
  'unknown_delegate',
  'person_cannot_handle_cases',
  'delegate_cannot_handle_cases',
  'delegate_is_self',
  'bad_period',
  'delegation_overlap',
  'delegate_away',
  'delegation_over',
  'not_found',
];
