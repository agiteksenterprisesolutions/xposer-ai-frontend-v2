// src/components/forms/AnswerFields.jsx
//
// Answer inputs that need more than one control: an amount with its currency,
// and a date with a time. Shared by the reporter form and staff manual entry
// (XPAI-119).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Input from "../ui/Input";
import { CURRENCIES, DEFAULT_CURRENCY, currencyDigits, fromMinorUnits, toMinorUnits } from "../../utils/reportTypes";
import { localNow, splitDateTime } from "../../utils/answerDates";

/**
 * Amount plus currency. The answer is `{ amount_minor, currency }` — money is
 * stored as an integer in the currency's smallest unit, never as a float.
 */
export const CurrencyField = ({ value, defaultCurrency, disabled, required, error, placeholder, onChange, onBlur }) => {
  const { t } = useTranslation("form");
  const currency = value?.currency || defaultCurrency || DEFAULT_CURRENCY;
  const [draft, setDraft] = useState(() => fromMinorUnits(value?.amount_minor, currency));

  useEffect(() => {
    const shown = toMinorUnits(draft, currency);
    if (shown !== (value?.amount_minor ?? null)) setDraft(fromMinorUnits(value?.amount_minor, currency));
    // Only an outside change (a loaded draft) should overwrite what's typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.amount_minor, currency]);

  const emit = (amount, code) => {
    const next = { amount_minor: toMinorUnits(amount, code), currency: code };
    onChange(next.amount_minor === null && amount === "" ? "" : next);
    return next;
  };

  const options = CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES];
  return (
    <div>
      <div className="flex gap-2">
        <select
          value={currency}
          onChange={(e) => emit(draft, e.target.value)}
          disabled={disabled}
          aria-label={t("fields.currency")}
          className="w-24 shrink-0 rounded-lg border border-line bg-subtle px-3 py-2.5 text-sm text-ink outline-none focus:border-line-accent"
        >
          {options.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <input
          type="text"
          inputMode="decimal"
          dir="ltr"
          aria-label={t("fields.amount")}
          value={draft}
          required={required}
          disabled={disabled}
          placeholder={placeholder || (0).toFixed(currencyDigits(currency))}
          onChange={(e) => {
            const next = e.target.value.replace(/[^0-9.]/g, "");
            const [whole, fraction] = next.split(".");
            if (fraction !== undefined && fraction.length > currencyDigits(currency)) return;
            setDraft(fraction === undefined ? whole : `${whole}.${fraction}`);
            emit(next, currency);
          }}
          onBlur={() => onBlur(emit(draft, currency))}
          aria-invalid={error ? "true" : undefined}
          className={`min-w-0 flex-1 rounded-lg border bg-subtle px-3 py-2.5 text-sm text-ink outline-none focus:border-line-accent ${
            error ? "border-danger-line" : "border-line"
          }`}
        />
      </div>
      {error && <p className="mt-1 text-xs text-danger-fg">{error}</p>}
    </div>
  );
};

export const DateTimeField = ({ value, disabled, required, error, onChange, onBlur }) => {
  const { t } = useTranslation("form");
  const [parts, setParts] = useState(() => splitDateTime(value));

  // Follow the value when it changes from outside (draft prefill, step switch),
  // but never clobber a half-entered pair the reporter is still working through.
  useEffect(() => {
    const incoming = splitDateTime(value);
    setParts((prev) =>
      `${prev.date}T${prev.time}` === `${incoming.date}T${incoming.time}` ? prev : incoming
    );
  }, [value]);

  const nowIso = localNow();
  const maxDate = nowIso.split("T")[0];
  const maxTime = parts.date === maxDate ? nowIso.slice(11, 16) : undefined;

  // A date on its own is not a valid answer, so a lone date defaults its time to
  // midnight rather than leaving the field silently empty.
  const commit = (next) => {
    setParts(next);
    const combined = next.date ? `${next.date}T${next.time || "00:00"}` : "";
    onChange(combined);
    return combined;
  };

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          type="date"
          aria-label={t("fields.date")}
          value={parts.date}
          max={maxDate}
          required={required}
          disabled={disabled}
          aria-invalid={error ? "true" : undefined}
          // On click only: opened on focus, the calendar held Tab (XPAI-111).
          onClick={(e) => {
            if (typeof e.target.showPicker === "function") {
              try { e.target.showPicker(); } catch { /* not allowed here */ }
            }
          }}
          onChange={(e) => commit({ ...parts, date: e.target.value })}
          onBlur={() => onBlur(parts.date ? `${parts.date}T${parts.time || "00:00"}` : "")}
          className={`outline-none focus:ring-1 ${error ? "border-danger-line" : ""}`}
        />
        <Input
          type="time"
          aria-label={t("fields.time")}
          value={parts.time}
          max={maxTime}
          required={required}
          disabled={disabled}
          aria-invalid={error ? "true" : undefined}
          onChange={(e) => commit({ ...parts, time: e.target.value.slice(0, 5) })}
          onBlur={() => onBlur(parts.date ? `${parts.date}T${parts.time || "00:00"}` : "")}
          className={`outline-none focus:ring-1 ${error ? "border-danger-line" : ""}`}
        />
      </div>
      {error && <p className="text-xs text-danger-fg">{error}</p>}
    </>
  );
};
