// src/utils/conditionalLogic.js
//
// A report type's show/hide rules for sections and questions, evaluated
// against the answers given so far. Shared by the reporter form and the staff
// "Log a report" form (XPAI-119), so both show the same questions.
//
//   conditional_logic: {
//     logic_type: 'and' | 'or',
//     rules: [{ when_question, operator, value, values, condition_type }],
//   }
//
// `condition_type` on the first rule says what a match does: `show` (default)
// shows the item, `skip` hides it.

const text = (v) => (typeof v === 'string' ? v.toLowerCase() : null);

/** One rule against the answers. An unknown operator never hides anything. */
export const evaluateRule = (rule, answers = {}) => {
  const { when_question, operator, value, values } = rule || {};
  const answer = answers?.[when_question];
  switch (operator) {
    // Loose on purpose: a number answer is compared with a string rule value.
    case 'equals': return answer == value;
    case 'not_equals': return answer != value;
    case 'contains':
      return text(answer) !== null && text(value) !== null ? text(answer).includes(text(value)) : false;
    case 'not_contains':
      return text(answer) !== null && text(value) !== null ? !text(answer).includes(text(value)) : true;
    case 'greater_than': return Number(answer) > Number(value);
    case 'less_than': return Number(answer) < Number(value);
    case 'in':
    case 'is_one_of':
      if (!Array.isArray(values)) return false;
      return Array.isArray(answer) ? answer.some((a) => values.includes(a)) : values.includes(answer);
    case 'not_in':
    case 'is_not_one_of':
      if (!Array.isArray(values)) return true;
      return Array.isArray(answer) ? !answer.some((a) => values.includes(a)) : !values.includes(answer);
    case 'is_empty':
      return !answer || answer === '' || (Array.isArray(answer) && answer.length === 0);
    case 'is_not_empty':
      return Boolean(answer) && answer !== '' && (!Array.isArray(answer) || answer.length > 0);
    case 'starts_with':
      return text(answer) !== null && text(value) !== null ? text(answer).startsWith(text(value)) : false;
    case 'ends_with':
      return text(answer) !== null && text(value) !== null ? text(answer).endsWith(text(value)) : false;
    default:
      return true;
  }
};

/** Whether the rules match: all of them (`and`, the default) or any (`or`). */
export const evaluateConditionalLogic = (conditionalLogic, answers = {}) => {
  if (!conditionalLogic?.rules?.length) return true;
  const results = conditionalLogic.rules.map((rule) => evaluateRule(rule, answers));
  return conditionalLogic.logic_type === 'or' ? results.some(Boolean) : results.every(Boolean);
};

/** Whether a section or question is shown, given the answers so far. */
export const isShown = (item, answers = {}) => {
  if (!item?.conditional_logic) return true;
  const matched = evaluateConditionalLogic(item.conditional_logic, answers);
  const conditionType = item.conditional_logic.rules?.[0]?.condition_type || 'show';
  return conditionType === 'skip' ? !matched : matched;
};
