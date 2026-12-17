// src/components/forms/PasswordChecklist.jsx
//
// A live list of password rules, each ticked as the typed value meets it.
// Point the field's aria-describedby at `id`. Rules come from
// utils/passwordPolicy (`{ id, label, test }`).
import { useTranslation } from 'react-i18next';
import { Check, Circle } from 'lucide-react';

const PasswordChecklist = ({ id, rules, value = '', className = '' }) => {
  const { t } = useTranslation('common');
  return (
    <ul id={id} className={`space-y-1 text-xs ${className}`}>
      {rules.map((rule) => {
        const met = rule.test(value);
        return (
          <li key={rule.id} className={`flex items-start gap-1.5 ${met ? 'text-success-fg' : 'text-ink-muted'}`}>
            {met ? (
              <Check className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="mt-0.5 h-2.5 w-2.5 shrink-0 mx-0.5" aria-hidden="true" />
            )}
            <span>
              {rule.label}
              {/* A symbol list stays left to right in Arabic too. */}
              {rule.detail && (
                <>
                  {' '}
                  <bdi dir="ltr" className="font-mono tracking-wider">{rule.detail}</bdi>
                </>
              )}
            </span>
            <span className="sr-only">: {met ? t('password.ruleMet') : t('password.ruleNotMet')}</span>
          </li>
        );
      })}
    </ul>
  );
};

export default PasswordChecklist;
