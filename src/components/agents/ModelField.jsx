// src/components/agents/ModelField.jsx
//
// The agent form's model choice (XPAI-263), from GET /org-agents/models:
//   1. "Service default (x)": no model_name; the agent runs on `default`;
//   2. the listed models. A deprecated one is offered only to an agent that
//      already has it, marked "being retired";
//   3. "Other…" (when `allow_custom`), which opens a box for an exact model ID.
// When the list can't be had (`available: false`, or the call failed) the
// field is the free-text box it always was. A saved model that isn't on the
// list stays selectable, so opening and saving an agent never changes it.
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Input from '../ui/Input';

const OTHER = '__other__';

const ModelField = ({ catalog, value, onChange, savedModel = null, readOnly = false, error = null }) => {
  const { t } = useTranslation('agents');
  const id = useId();
  const models = catalog?.models || [];
  const usable = models.filter((m) => !m.deprecated || m.id === savedModel);
  const listed = (code) => usable.some((m) => m.id === code);
  const allowCustom = catalog?.allow_custom !== false;
  // Typed by hand (Other…), or a saved model the list doesn't have.
  const [other, setOther] = useState(() => Boolean(value) && !listed(value));

  if (!catalog?.available) {
    return (
      <Input
        label={t('editor.model')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        readOnly={readOnly}
        error={error}
        helperText={catalog ? t('editor.modelListUnavailable') : t('editor.serviceDefault')}
        className="font-mono"
        dir="ltr"
      />
    );
  }

  // A saved, unlisted model when custom models are off: kept as its own
  // option rather than silently swapped for something else.
  const keepsUnlisted = !allowCustom && Boolean(savedModel) && !listed(savedModel);
  const selected = other ? (allowCustom ? OTHER : savedModel) : value || '';

  const choose = (next) => {
    if (next === OTHER) {
      setOther(true);
      onChange(listed(value) ? '' : value);
    } else {
      setOther(next === savedModel && keepsUnlisted);
      onChange(next);
    }
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink-secondary">
        {t('editor.model')}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-subtle" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
        <select
          id={id}
          value={selected}
          onChange={(event) => choose(event.target.value)}
          disabled={readOnly}
          aria-invalid={error && !other ? 'true' : undefined}
          aria-describedby={`${id}-hint`}
          className={`block h-10 w-full cursor-pointer appearance-none rounded-lg border bg-subtle ps-3 pe-9 text-base text-ink outline-none focus:ring-2 focus:ring-accent-ring disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
            error && !other ? 'border-danger-line' : 'border-line hover:border-line-strong focus:border-line-accent'
          }`}
        >
          <option value="">
            {catalog.default ? t('editor.modelDefaultNamed', { model: catalog.default }) : t('editor.modelDefault')}
          </option>
          {usable.map((m) => (
            <option key={m.id} value={m.id}>
              {m.deprecated ? t('editor.modelRetiring', { model: m.label || m.id }) : m.label || m.id}
            </option>
          ))}
          {keepsUnlisted && <option value={savedModel}>{t('editor.modelUnlisted', { model: savedModel })}</option>}
          {allowCustom && <option value={OTHER}>{t('editor.modelOther')}</option>}
        </select>
      </div>
      {error && !other ? (
        <p id={`${id}-hint`} className="ps-1 text-xs text-danger-fg">{error}</p>
      ) : (
        <p id={`${id}-hint`} className="ps-1 text-xs text-ink-subtle">
          {other && allowCustom ? t('editor.modelOtherHint') : t('editor.modelHint')}
        </p>
      )}
      {other && allowCustom && (
        <Input
          label={t('editor.modelId')}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          readOnly={readOnly}
          error={error}
          placeholder="provider-model-name"
          className="font-mono"
          dir="ltr"
          autoFocus={!readOnly && !savedModel}
        />
      )}
    </div>
  );
};

/** The catalog entry the agent will actually run on (its own model, or the default). */
export const effectiveModel = (catalog, modelName) =>
  catalog?.available ? (catalog.models || []).find((m) => m.id === (modelName || catalog.default)) || null : null;

export default ModelField;
