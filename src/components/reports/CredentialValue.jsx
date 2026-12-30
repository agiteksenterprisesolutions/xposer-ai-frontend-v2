// src/components/reports/CredentialValue.jsx
//
// A report number or report password, shown exactly as stored (XPAI-229).
// Inside an Arabic or Urdu page the bidi algorithm would move a leading or
// trailing symbol to the other end ("Ab3dEfg^" read as "^Ab3dEfg"), and a
// reporter who writes it down that way is locked out for good. An isolated
// left-to-right run keeps every character in order, while the line around it
// keeps the page's direction and alignment.

const CredentialValue = ({ value, className = '' }) => (
  <bdi dir="ltr" translate="no" className={className || undefined}>
    {value}
  </bdi>
);

export default CredentialValue;
