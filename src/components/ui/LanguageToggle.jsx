// src/components/ui/LanguageToggle.jsx
//
// The interface language. With two languages it is one button that shows the
// language you'd switch *to*, in that language (someone looking for Arabic
// scans for العربية). With more (the reporter side, XPAI-112) it opens a menu
// of every language, each written in itself. Each name carries its `lang` so
// screen readers pronounce it.
import { useEffect, useId, useRef, useState } from 'react';
import { Check, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, CHOSEN_KEY } from '../../i18n';

const choose = (i18n, code) => {
  try {
    localStorage.setItem(CHOSEN_KEY, '1');
  } catch {
    /* private mode: the choice still applies to this page */
  }
  i18n.changeLanguage(code);
};

const buttonClass = (compact, className) =>
  [
    'inline-flex items-center gap-1.5 h-9 rounded-lg text-sm text-ink-muted bg-transparent border border-transparent',
    'transition-colors hover:text-ink hover:bg-hover',
    compact ? 'w-9 justify-center' : 'px-2.5',
    className,
  ].join(' ');

const LanguageToggle = ({ className = '', compact = false, languages = LANGUAGES }) => {
  const { i18n, t } = useTranslation('common');
  const current = i18n.resolvedLanguage || 'en';

  if (languages.length <= 2) {
    const next = languages.find((l) => l.code !== current) || languages[0];
    if (!next || next.code === current) return null;
    return (
      <button
        type="button"
        onClick={() => choose(i18n, next.code)}
        lang={next.code}
        aria-label={compact ? t('language.switchTo', { language: next.native, lng: next.code }) : undefined}
        title={t('language.switchTo', { language: next.native, lng: next.code })}
        className={buttonClass(compact, className)}
      >
        <Languages className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!compact && <span>{next.native}</span>}
      </button>
    );
  }

  return <LanguageMenu languages={languages} current={current} compact={compact} className={className} />;
};

const LanguageMenu = ({ languages, current, compact, className }) => {
  const { i18n, t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);
  const menuId = useId();
  const active = languages.find((l) => l.code === current) || languages[0];

  useEffect(() => {
    if (!open) return undefined;
    const index = Math.max(0, languages.findIndex((l) => l.code === current));
    itemRefs.current[index]?.focus();
    const onDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, languages, current]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const onMenuKey = (event) => {
    const items = itemRefs.current.filter(Boolean);
    const at = items.indexOf(document.activeElement);
    const move = (to) => {
      event.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') close(false);
  };

  const label = t('language.current', { language: active.native });

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={buttonClass(compact, className)}
      >
        <Languages className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!compact && <span lang={active.code}>{active.native}</span>}
      </button>
      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={t('language.label')}
          onKeyDown={onMenuKey}
          className="absolute end-0 top-full z-50 mt-1 min-w-44 rounded-xl border border-line bg-surface p-1 shadow-lg"
        >
          {languages.map((lang, index) => {
            const selected = lang.code === current;
            return (
              <li key={lang.code} role="none">
                <button
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  tabIndex={-1}
                  lang={lang.code}
                  onClick={() => {
                    choose(i18n, lang.code);
                    close();
                  }}
                  className={`flex w-full min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-start text-sm transition-colors hover:bg-hover focus:bg-hover focus:outline-none ${
                    selected ? 'font-semibold text-ink' : 'text-ink-muted'
                  }`}
                >
                  <span className="flex-1"><bdi>{lang.native}</bdi></span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-accent-fg" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default LanguageToggle;
