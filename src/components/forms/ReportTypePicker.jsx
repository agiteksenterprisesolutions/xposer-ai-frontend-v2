// src/components/forms/ReportTypePicker.jsx
//
// How a reporter reaches the right form: category first, a search box over
// every type, a description under each one, and "Other / not sure" as a
// choice of its own. With `exits`, a deflection popup opens first and points
// things that aren't whistleblowing reports (customer complaints, HR
// requests) to their own route; closing it carries on to the categories.
//
// Clicks to a form: close the popup → category → type is three; a category
// with one type, "Other / not sure" with one type, and a search result each
// save a click.
import { Fragment, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronRight, ExternalLink, HelpCircle, Search, ShieldCheck, X } from 'lucide-react';
import Card from '../ui/Card';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import { localized } from '../../api/jurisdiction';
import { contentLang } from '../../utils/contentLang';

// Pack text is `{ en, ar }`; show the interface language when the pack has it.

// The types under a category card: "A، B و3 أنواع أخرى". Each name is its own
// <bdi lang>, so a screen reader reads an English name in English inside an
// Arabic sentence (XPAI-229, WCAG 3.1.2). The sentence around them is
// translated; the names are slotted into its {{names}} placeholder.
const NAMES_SLOT = '\u2063';
const TypeNames = ({ types, t }) => {
  const shown = types.length > 2 ? types.slice(0, 2) : types;
  const names = shown.map((type, index) => (
    <Fragment key={type.id || type.code || type.name}>
      {index > 0 && t('picker.listSeparator')}
      <bdi lang={contentLang(type.name)}>{type.name}</bdi>
    </Fragment>
  ));
  if (types.length <= 2) return names;
  const [before, after = ''] = t('picker.andMore', { names: NAMES_SLOT, count: types.length - 2 }).split(NAMES_SLOT);
  return (
    <>
      {before}
      {names}
      {after}
    </>
  );
};

const pick = (text, lang) => (text && typeof text === 'object' && text[lang]) || localized(text);

const GENERAL = 'General';
const isOtherCategory = (category) => /\bother\b|not\s*sure/i.test(category || '');
const isOtherType = (type) => isOtherCategory(type.category) || /not\s*sure/i.test(type.name || '');

const haystackOf = (type) => [type.name, type.description, type.category, type.code].filter(Boolean).join(' ').toLowerCase();

/** Types containing every word; failing that, those containing any, most words first. */
export function searchReportTypes(types, words) {
  if (!words.length) return [];
  const scored = types
    .map((type) => {
      const haystack = haystackOf(type);
      return { type, hits: words.filter((w) => haystack.includes(w)).length };
    })
    .filter((x) => x.hits > 0);
  const all = scored.filter((x) => x.hits === words.length);
  const pool = all.length ? all : scored;
  return pool.sort((a, b) => b.hits - a.hits || a.type.name.localeCompare(b.type.name)).map((x) => x.type);
}

/** Types grouped by category (alphabetical), with the "Other / not sure" types kept apart. */
export function groupReportTypes(types) {
  const other = [];
  const byCategory = new Map();
  for (const type of types) {
    if (isOtherType(type)) {
      other.push(type);
      continue;
    }
    const key = type.category?.trim() || GENERAL;
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(type);
  }
  const categories = [...byCategory.entries()]
    .map(([name, list]) => ({ name, types: [...list].sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => (a.name === GENERAL) - (b.name === GENERAL) || a.name.localeCompare(b.name));
  return { categories, other };
}

const RowButton = ({ onClick, disabled, children, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`group flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-4 text-start transition-[border-color,box-shadow] hover:border-line-accent hover:shadow-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
  >
    <span className="min-w-0 flex-1">{children}</span>
    <ChevronRight className="h-5 w-5 shrink-0 text-ink-subtle transition-colors group-hover:text-accent-fg" />
  </button>
);

const TypeRow = ({ type, onSelect, disabled, showCategory }) => {
  const { t } = useTranslation('submit');
  return (
    <RowButton onClick={() => onSelect(type)} disabled={disabled}>
      <span className="block font-semibold leading-snug text-ink"><bdi lang={contentLang(type.name)}>{type.name}</bdi></span>
      <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
        {type.description ? <bdi lang={contentLang(type.description)}>{type.description}</bdi> : t('picker.defaultDescription')}
      </span>
      {showCategory && type.category && <span className="mt-1.5 block text-xs text-ink-subtle"><bdi lang={contentLang(type.category)}>{type.category}</bdi></span>}
    </RowButton>
  );
};

const BackLink = ({ onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
  >
    <ArrowLeft className="h-4 w-4" /> {children}
  </button>
);

// A link from pack data opens only if it's a web, email or phone address, never javascript: or data:.
const safeUrl = (url) => (typeof url === 'string' && /^(https?:|mailto:|tel:)/i.test(url.trim()) ? url.trim() : null);

/** The exits on their own, for a page that shows them before the picker (the anonymous credentials step). */
export const DeflectionExits = ({ exits }) => {
  const { t, i18n } = useTranslation('submit');
  const lang = i18n.resolvedLanguage || 'en';
  return (
  <ul className="space-y-2">
    {exits.map((exit) => {
      // The built-in fallback exits carry translation keys; pack exits carry their own text.
      const label = (exit.labelKey && t(exit.labelKey)) || pick(exit.label, lang) || exit.code;
      const description = (exit.descriptionKey && t(exit.descriptionKey)) || pick(exit.description, lang);
      const url = safeUrl(exit.url);
      const body = (
        <>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <span dir="auto" lang={exit.labelKey ? undefined : contentLang(label)}>{label}</span>
            {url && <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />}
          </span>
          {description && <span className="mt-0.5 block text-sm text-ink-muted"><bdi lang={exit.descriptionKey ? undefined : contentLang(description)}>{description}</bdi></span>}
        </>
      );
      return (
        <li key={exit.code}>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-lg border border-line px-4 py-3 transition-colors hover:border-line-strong hover:bg-hover"
            >
              {body}
              <span className="sr-only">{t('picker.opensInNewTab')}</span>
            </a>
          ) : (
            <div className="rounded-lg border border-line px-4 py-3">{body}</div>
          )}
        </li>
      );
    })}
  </ul>
  );
};

const PickerBody = ({ types, loading = false, error = null, onSelect, disabled = false, onReopenDeflection = null, wide = true }) => {
  const { t } = useTranslation('submit');
  const grid = `grid gap-3 sm:grid-cols-2 ${wide ? 'lg:grid-cols-3' : ''}`;
  const [step, setStep] = useState('categories');
  const [category, setCategory] = useState(null); // a category name, or 'other' / 'all'
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);

  const { categories, other } = useMemo(() => groupReportTypes(types || []), [types]);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = useMemo(
    () => searchReportTypes(types || [], words),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [types, query],
  );

  const openCategory = (name, list) => {
    // One type in it: that type is the answer, so skip the list.
    if (list.length === 1) return onSelect(list[0]);
    setCategory(name);
    setStep('types');
  };

  const openOther = () => {
    if (other.length) return openCategory('other', other);
    // No "not sure" type configured: let the reporter browse everything.
    setCategory('all');
    setStep('types');
  };

  if (loading) {
    return (
      <div className={grid} aria-busy="true">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="rounded-xl border border-line bg-surface p-4">
            <Skeleton.Text size="base" className="mb-2 w-2/3" />
            <Skeleton.Lines lines={2} />
          </div>
        ))}
      </div>
    );
  }

  if (error) return <Alert variant="error">{error}</Alert>;

  if (!types?.length) {
    return (
      <Card>
        <Alert variant="warning">
          <p className="font-medium">{t('picker.noTypesTitle')}</p>
          <p className="mt-1 text-sm">{t('picker.noTypesBody')}</p>
        </Alert>
      </Card>
    );
  }

  if (step === 'types') {
    const list =
      category === 'other' ? other : category === 'all' ? [...types].sort((a, b) => a.name.localeCompare(b.name)) : categories.find((c) => c.name === category)?.types || [];
    const title = category === 'other' ? t('picker.other') : category === 'all' ? t('picker.allTypes') : category;
    return (
      <div>
        <BackLink
          onClick={() => {
            setStep('categories');
            setCategory(null);
          }}
        >
          {t('picker.allCategories')}
        </BackLink>
        <h2 className="text-xl font-semibold text-ink"><bdi lang={contentLang(title)}>{title}</bdi></h2>
        <p className="mt-1 mb-4 text-sm text-ink-muted">{t('picker.chooseHint')}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((type) => (
            <TypeRow key={type.id} type={type} onSelect={onSelect} disabled={disabled} showCategory={category === 'all'} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-xl font-semibold text-ink">{t('picker.heading')}</h2>
      <p className="mt-1 mb-4 text-sm text-ink-muted">
        {t('picker.subheading')}
        {onReopenDeflection && (
          <>
            {' '}
            <button type="button" onClick={onReopenDeflection} className="font-medium text-link hover:underline">
              {t('picker.notSure')}
            </button>
          </>
        )}
      </p>

      <div className="relative mb-5" role="search">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('picker.searchPlaceholder')}
          aria-label={t('picker.searchLabel')}
          className="h-11 w-full rounded-xl border border-line-strong bg-surface ps-9 pe-10 text-sm text-ink placeholder:text-ink-subtle focus:border-line-accent focus:outline-none focus:ring-2 focus:ring-accent-ring [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-ink-subtle hover:bg-hover hover:text-ink"
            aria-label={t('picker.clearSearch')}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {words.length > 0 ? (
        <div aria-live="polite">
          <p className="mb-3 text-sm text-ink-muted">
            {results.length ? t('picker.matches', { count: results.length }) : t('picker.noMatches')}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {results.map((type) => (
              <TypeRow key={type.id} type={type} onSelect={onSelect} disabled={disabled} showCategory />
            ))}
          </div>
          {!results.length && (
            <RowButton onClick={openOther} disabled={disabled} className="border-dashed">
              <span className="flex items-center gap-2 font-semibold text-ink">
                <HelpCircle className="h-4 w-4 text-accent-fg" /> {t('picker.other')}
              </span>
              <span className="mt-1 block text-sm text-ink-muted">{t('picker.otherSearchHint')}</span>
            </RowButton>
          )}
        </div>
      ) : (
        <div className={grid}>
          {categories.map((c) => (
            <RowButton key={c.name} onClick={() => openCategory(c.name, c.types)} disabled={disabled}>
              <span className="block font-semibold leading-snug text-ink"><bdi lang={contentLang(c.name)}>{c.name}</bdi></span>
              <span className="mt-1 block text-sm text-ink-muted line-clamp-2">
                {c.types.length === 1
                  ? <bdi lang={contentLang(c.types[0].description || c.types[0].name)}>{c.types[0].description || c.types[0].name}</bdi>
                  : <TypeNames types={c.types} t={t} />}
              </span>
            </RowButton>
          ))}
          <RowButton onClick={openOther} disabled={disabled} className="border-dashed bg-subtle-solid">
            <span className="flex items-center gap-2 font-semibold text-ink">
              <HelpCircle className="h-4 w-4 text-accent-fg" /> {t('picker.other')}
            </span>
            <span className="mt-1 block text-sm text-ink-muted">
              {other.length === 1 && other[0].description
                ? other[0].description
                : t('picker.otherHint')}
            </span>
          </RowButton>
        </div>
      )}
    </div>
  );
};

/**
 * "Is this the right place?" as a popup. Closing it, by the button, the X or
 * Escape, is how the reporter carries on.
 */
export const DeflectionModal = ({ isOpen, onClose, exits }) => {
  const { t } = useTranslation('submit');
  return (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    title={t('deflection.title')}
    size="large"
    footer={
      <div className="flex justify-end">
        <Button startIcon={ShieldCheck} onClick={onClose} className="w-full sm:w-auto">
          {t('deflection.continue')}
        </Button>
      </div>
    }
  >
    <div className="space-y-4" data-tour="picker-deflection">
      <p className="text-sm leading-relaxed text-ink-muted">
        {t('deflection.intro')}
      </p>
      <DeflectionExits exits={exits} />
      <Alert variant="info">
        {t('deflection.misconductNote')}
      </Alert>
    </div>
  </Modal>
  );
};

/** The picker, with the deflection popup open on arrival when `exits` are given (unless `openDeflection` is false). */
const ReportTypePicker = ({ exits = null, openDeflection = true, ...props }) => {
  const hasExits = Boolean(exits?.length);
  const [deflecting, setDeflecting] = useState(hasExits && openDeflection);
  return (
    <>
      <PickerBody {...props} onReopenDeflection={hasExits ? () => setDeflecting(true) : null} />
      {hasExits && <DeflectionModal isOpen={deflecting} onClose={() => setDeflecting(false)} exits={exits} />}
    </>
  );
};

export default ReportTypePicker;
