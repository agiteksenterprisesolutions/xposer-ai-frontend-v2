// src/components/hierarchy/RoleFilter.jsx
//
// The directory's role filter: pick any number of roles; people holding any
// of them are listed (sent as repeated `role_code`). A button that opens a
// list of checkboxes; Escape or a click outside closes it.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const RoleFilter = ({ roles, selected, onChange }) => {
  const { t } = useTranslation('hierarchy');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();
  const labelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (code) =>
    onChange(selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code]);

  const nameOf = (code) => roles.find((r) => r.code === code)?.name || code;
  const summary =
    selected.length === 0
      ? t('directory.allRoles')
      : selected.length === 1
        ? nameOf(selected[0])
        : t('directory.rolesSelected', { count: selected.length });

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${t('directory.filterRole')}: ${summary}`}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-subtle px-3 py-2 text-sm text-ink sm:w-48 ${
          selected.length ? 'border-line-accent' : 'border-line'
        }`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute start-0 z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-line bg-surface p-2 shadow-lg"
        >
          <p id={labelId} className="px-2 pb-1 pt-0.5 text-xs font-semibold text-ink-muted">
            {t('directory.filterRole')}
          </p>
          <div role="group" aria-labelledby={labelId} className="max-h-64 overflow-y-auto">
            {roles.length === 0 ? (
              <p className="px-2 py-1.5 text-sm text-ink-muted">{t('directory.noRoles')}</p>
            ) : (
              roles.map((role) => (
                <label key={role.code} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-secondary hover:bg-hover">
                  <input
                    type="checkbox"
                    checked={selected.includes(role.code)}
                    onChange={() => toggle(role.code)}
                    className="h-4 w-4 rounded border-line-strong"
                  />
                  <span dir="auto">{role.name}</span>
                </label>
              ))
            )}
          </div>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="mt-1 w-full rounded-md px-2 py-1.5 text-start text-sm font-medium text-link hover:bg-hover"
            >
              {t('directory.clearRoles')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default RoleFilter;
