// src/components/reports/CaseSearchField.jsx
//
// "Other case" in the link form (XPAI-167): a search over the cases the user
// can open (GET /reports/?search=, which matches the number, title and
// description), instead of a number typed from memory. Picking a result
// fills in its number; a number typed in full still works without picking.
//
// ARIA 1.2 combobox: the input owns a listbox, arrows move the active option,
// Enter picks it, Escape closes the list.
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import Input from '../ui/Input';
import { StatusBadge } from '../ui/Badge';
import { reportsAPI } from '../../api/reports';
import { useDebounce } from '../../hooks/useDebounce';
import { getReportTitle } from '../../utils/reports';

const MIN_CHARS = 2;
const LIMIT = 8;

const CaseSearchField = ({ value, onChange, excludeIds = [], error, autoFocus }) => {
  const { t } = useTranslation('cases');
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const query = useDebounce(value.trim().replace(/^#/, ''), 300);
  const blurTimer = useRef(null);
  const exclude = excludeIds.map(String).join(',');

  useEffect(() => {
    if (query.length < MIN_CHARS) {
      setResults([]);
      setLoading(false);
      return undefined;
    }
    let live = true;
    setLoading(true);
    const skip = new Set(exclude ? exclude.split(',') : []);
    reportsAPI
      .getAllReports({ search: query, page_size: LIMIT + skip.size })
      .then((data) => {
        if (!live) return;
        const items = Array.isArray(data) ? data : data?.items || [];
        setResults(items.filter((r) => !skip.has(String(r.id))).slice(0, LIMIT));
        setActive(-1);
      })
      .catch(() => live && setResults([]))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [query, exclude]);

  useEffect(() => () => clearTimeout(blurTimer.current), []);

  const pick = (report) => {
    onChange(String(report.report_number));
    setOpen(false);
    setActive(-1);
  };

  const showList = open && query.length >= MIN_CHARS;
  const optionId = (i) => `${listId}-opt-${i}`;

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (results.length ? (i + 1) % results.length : -1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => (results.length ? (i <= 0 ? results.length - 1 : i - 1) : -1));
    } else if (event.key === 'Enter' && showList && active >= 0 && results[active]) {
      // Picks the option instead of submitting the form.
      event.preventDefault();
      pick(results[active]);
    } else if (event.key === 'Escape' && showList) {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <Input
        label={t('links.caseSearch')}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Let a click on an option land first.
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        dir="auto"
        required
        autoFocus={autoFocus}
        error={error}
        helperText={t('links.caseSearchHint')}
        startAdornment={<Search className="h-4 w-4 text-ink-subtle" aria-hidden="true" />}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={t('links.caseSearchResults')}
        hidden={!showList}
        className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-lg"
      >
        {loading && results.length === 0 && <li className="px-3 py-2 text-sm text-ink-muted">{t('links.searching')}</li>}
        {!loading && results.length === 0 && <li className="px-3 py-2 text-sm text-ink-muted">{t('links.noMatches')}</li>}
        {results.map((report, i) => (
          <li
            key={report.id}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            // mousedown, not click: it runs before the input's blur.
            onMouseDown={(e) => {
              e.preventDefault();
              pick(report);
            }}
            onMouseEnter={() => setActive(i)}
            className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === active ? 'bg-accent-soft' : 'hover:bg-hover'}`}
          >
            <span className="min-w-0">
              <span className="font-mono text-ink" dir="ltr">
                #{report.report_number}
              </span>
              {getReportTitle(report) && (
                <span className="ms-2 truncate text-ink-muted" dir="auto">
                  {getReportTitle(report)}
                </span>
              )}
            </span>
            {report.status && <StatusBadge status={report.status} />}
          </li>
        ))}
      </ul>
      <span className="sr-only" role="status">
        {showList && !loading ? t('links.resultCount', { count: results.length }) : ''}
      </span>
    </div>
  );
};

export default CaseSearchField;
