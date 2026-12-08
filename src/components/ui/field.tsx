'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDate, formatGregorian, isPartialNumber, parseLocaleNumber, toLatinDigits, toPersianDigits } from '../../lib/utils/formatting';
import { isoToJalali, JALALI_MONTHS, jalaliMonthLength, jalaliToIso, todayIso } from '../../lib/utils/jalali';
import { InlineHelp } from './inline-help';

const controlBase =
  // 16px text: iOS Safari zooms into smaller inputs. 44px min height for touch.
  'w-full bg-elevated border rounded-md px-3 py-2.5 min-h-11 text-primary text-base transition-colors focus:border-accent';

const border = (error?: string, warning?: string) => (error ? ' border-danger' : warning ? ' border-warning' : ' border-control');

interface ShellProps {
  label: string;
  /** Short explanation of the term, opened from a (?) button next to the label. */
  help?: ReactNode;
  /** Kept for callers: shown as help when no `help` is given. */
  hint?: string;
  error?: string;
  warning?: string;
  htmlFor: string;
  /** Visible note under the control (units, source…). */
  note?: ReactNode;
  children: ReactNode;
}

function Shell({ label, help, hint, error, warning, htmlFor, note, children }: ShellProps) {
  const msgId = `${htmlFor}-msg`;
  const tip = help ?? hint;
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 mb-1.5 min-w-0">
        <label htmlFor={htmlFor} className="text-sm text-secondary leading-5">
          {label}
        </label>
        {tip && <InlineHelp term={label}>{tip}</InlineHelp>}
      </div>
      {children}
      {(error || warning) && (
        <p id={msgId} role={error ? 'alert' : undefined} className={`text-xs leading-5 mt-1 ${error ? 'text-danger' : 'text-warning'}`}>
          {error ?? warning}
        </p>
      )}
      {note && !error && <div className="text-xs leading-5 mt-1 text-muted">{note}</div>}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  suffix?: string;
  help?: ReactNode;
  hint?: string;
  error?: string;
  warning?: string;
  note?: ReactNode;
  /** Show errors before the user has touched the field (e.g. after a submit attempt). */
  forceErrors?: boolean;
  step?: number;
  /** Show Persian digits while typing (default; any digits are accepted). */
  persian?: boolean;
  placeholder?: string;
}

/**
 * PersianNumericInput. Accepts Persian, Arabic and Latin digits and the usual separators;
 * keeps partial text while typing («۰.», «−») and reports only valid numbers upward.
 * Digits are shown in Persian 1:1 (same length), and the caret is restored after
 * each keystroke so it never jumps. Grouping («۱۰٬۰۰۰») is added only on blur.
 * The displayed text is never the source of calculations — `value` is.
 */
export function NumberField({ label, value, onChange, suffix, help, hint, error, warning, note, forceErrors, persian = true, placeholder }: NumberFieldProps) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [touched, setTouched] = useState(false);
  const show = (s: string) => (persian ? toPersianDigits(s) : s);
  const pretty = (x: number) => (Number.isFinite(x) ? (persian ? groupFa(x) : String(x)) : '');
  const [draft, setDraft] = useState(() => pretty(value));

  // Follow external changes (market fetched, reset) without touching what the user is typing.
  useEffect(() => {
    const typed = parseLocaleNumber(draft);
    if (typed !== value && !(Number.isNaN(typed) && Number.isNaN(value))) setDraft(pretty(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to external value changes
  }, [value]);

  useLayoutEffect(() => {
    if (caret.current !== null && ref.current && document.activeElement === ref.current) {
      ref.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [draft]);

  const visibleError = touched || forceErrors ? error : undefined;

  return (
    <Shell label={label} help={help} hint={hint} error={visibleError} warning={warning} htmlFor={id} note={note}>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          dir="ltr"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          className={`${controlBase}${border(visibleError, warning)} num text-left${suffix ? (suffix.length > 4 ? ' pr-20' : suffix.length > 2 ? ' pr-16' : ' pr-11') : ''}`}
          value={draft}
          aria-invalid={!!visibleError}
          aria-describedby={visibleError || warning ? `${id}-msg` : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            caret.current = e.target.selectionStart;
            setDraft(show(toLatinDigits(raw).replace(/[−–]/g, '-')));
            const n = parseLocaleNumber(raw);
            if (Number.isFinite(n)) onChange(n);
            else if (raw.trim() === '') onChange(NaN);
          }}
          onBlur={() => {
            setTouched(true);
            const n = parseLocaleNumber(draft);
            if (Number.isFinite(n)) setDraft(persian ? groupFa(n) : String(n));
            else if (!isPartialNumber(draft)) return;
          }}
        />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none">{suffix}</span>}
      </div>
    </Shell>
  );
}

/** Full-precision display with Persian grouping: 10000.125 → «۱۰٬۰۰۰.۱۲۵» (round-trips through the parser). */
function groupFa(n: number): string {
  const [int, frac] = String(Math.abs(n)).split('.');
  if (/e/i.test(int)) return toPersianDigits(String(n));
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return toPersianDigits(`${n < 0 ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`);
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  help?: ReactNode;
  hint?: string;
  error?: string;
  ltr?: boolean;
}

export function TextField({ label, value, onChange, placeholder, help, hint, error, ltr }: TextFieldProps) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const visibleError = touched ? error : undefined;
  return (
    <Shell label={label} help={help} hint={hint} error={visibleError} htmlFor={id}>
      <input
        id={id}
        type="text"
        dir={ltr ? 'ltr' : undefined}
        placeholder={placeholder}
        className={`${controlBase}${border(visibleError)}${ltr ? ' font-mono text-sm' : ''}`}
        value={value}
        aria-invalid={!!visibleError}
        onBlur={() => setTouched(true)}
        onChange={(e) => onChange(e.target.value)}
      />
    </Shell>
  );
}

const FA = '۰۱۲۳۴۵۶۷۸۹';
const faDigits = (s: string) => s.replace(/[0-9]/g, (d) => FA[Number(d)]);
/** Typed digits only (Persian, Arabic or Latin), as Latin, at most `n`. */
const digitsOnly = (s: string, n: number) => toLatinDigits(s).replace(/\D/g, '').slice(0, n);

export const DATE_FORMAT_ERROR = 'این تاریخ در تقویم شمسی وجود ندارد؛ روز، ماه و سال را بررسی کنید.';

interface Parts {
  d: string;
  m: string;
  y: string;
}
const partsOf = (iso: string): Parts => {
  const j = isoToJalali(iso);
  return j ? { d: String(j.jd), m: String(j.jm), y: String(j.jy) } : { d: '', m: '', y: '' };
};
const isoOf = (p: Parts) => (p.d && p.m && p.y.length === 4 ? jalaliToIso({ jy: Number(p.y), jm: Number(p.m), jd: Number(p.d) }) : null);
const isEmpty = (p: Parts) => !p.d && !p.m && !p.y;

/**
 * A Jalali date as day, month (by name) and year — «۲۱ مهر ۱۴۰۵» — with no separator to
 * type (a phone's numeric keypad has none, and the browser's picker is Gregorian only).
 * Reports a Gregorian «yyyy-mm-dd» upward once the date is whole, '' when cleared;
 * `onBad` tells whether the parts make a day that does not exist.
 */
function JalaliInput({ id, value, onChange, onBad, invalid }: { id?: string; value: string; onChange: (iso: string) => void; onBad?: (bad: boolean) => void; invalid?: boolean }) {
  const [parts, setParts] = useState<Parts>(() => partsOf(value));

  // Follow external changes (reset, «امروز») without touching a date being entered.
  useEffect(() => {
    if (isoOf(parts) !== value.slice(0, 10) && !(isEmpty(parts) && value === '')) setParts(partsOf(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to external value changes
  }, [value]);

  const set = (next: Partial<Parts>) => {
    const p = { ...parts, ...next };
    setParts(p);
    const iso = isoOf(p);
    if (iso) onChange(iso);
    else if (isEmpty(p)) onChange('');
    onBad?.(!!(p.d && p.m && p.y.length === 4 && !iso));
  };
  const box = `${controlBase}${border(invalid ? 'x' : undefined)} num text-center px-1.5 sm:px-2`;

  return (
    <div role="group" aria-label="تاریخ شمسی" className="grid grid-cols-[2.85rem_minmax(0,1fr)_3.75rem] sm:grid-cols-[4rem_minmax(0,1fr)_5rem] gap-1 sm:gap-2 min-w-0">
      <input id={id} aria-label="روز" inputMode="numeric" autoComplete="off" placeholder="روز" className={box} value={faDigits(parts.d)} aria-invalid={!!invalid} onChange={(e) => set({ d: digitsOnly(e.target.value, 2) })} />
      <div className="relative min-w-0">
        <select aria-label="ماه" className={`${controlBase}${border(invalid ? 'x' : undefined)} appearance-none pl-6 sm:pl-8 px-2 text-sm sm:text-base`} value={parts.m} aria-invalid={!!invalid} onChange={(e) => set({ m: e.target.value })}>
          <option value="">ماه</option>
          {JALALI_MONTHS.map((name, i) => (
            <option key={name} value={String(i + 1)}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={14} className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden />
      </div>
      <input aria-label="سال" inputMode="numeric" autoComplete="off" placeholder="سال" className={box} value={faDigits(parts.y)} aria-invalid={!!invalid} onChange={(e) => set({ y: digitsOnly(e.target.value, 4) })} />
    </div>
  );
}

const dateNote = (iso: string) => (
  <>
    {formatDate(iso)} · <span className="text-muted">میلادی {formatGregorian(iso)}</span>
  </>
);

interface DateFieldProps {
  label: string;
  /** Gregorian «yyyy-mm-dd» ('' when empty). */
  value: string;
  onChange: (iso: string) => void;
  help?: ReactNode;
  hint?: string;
  error?: string;
  /** Latest allowed day, «yyyy-mm-dd». */
  max?: string;
}

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

function JalaliCalendarPopover({
  value,
  max,
  onSelect,
  onClose,
}: {
  value: string;
  max?: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
}) {
  const today = todayIso();
  const seed = isoToJalali(value || today) ?? { jy: 1405, jm: 9, jd: 17 };
  const [view, setView] = useState<{ jy: number; jm: number }>({ jy: seed.jy, jm: seed.jm });

  const daysInMonth = jalaliMonthLength(view.jy, view.jm);
  const firstIso = jalaliToIso({ jy: view.jy, jm: view.jm, jd: 1 });
  // JS getDay(): 0=Sun..6=Sat -> Persian week starts Saturday (0)
  const startOffset = firstIso ? (new Date(`${firstIso}T12:00:00Z`).getUTCDay() + 1) % 7 : 0;

  const shiftMonth = (delta: number) => {
    setView((v) => {
      let jm = v.jm + delta;
      let jy = v.jy;
      if (jm < 1) {
        jm = 12;
        jy -= 1;
      } else if (jm > 12) {
        jm = 1;
        jy += 1;
      }
      return { jy, jm };
    });
  };

  return (
    <div
      role="dialog"
      aria-label="تقویم شمسی"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="absolute z-50 left-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-sx-border bg-sx-surface p-3 sx-pop flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="ماه قبل"
          className="grid place-items-center size-8 rounded-lg hover:bg-sx-raised text-sx-muted hover:text-sx-text transition-colors"
        >
          <ChevronRight size={16} />
        </button>
        <span className="text-sm font-semibold text-sx-text">
          {JALALI_MONTHS[view.jm - 1]} <span className="num">{faDigits(String(view.jy))}</span>
        </span>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="ماه بعد"
          className="grid place-items-center size-8 rounded-lg hover:bg-sx-raised text-sx-muted hover:text-sx-text transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-sx-muted">
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1 font-medium">
            {w}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {Array.from({ length: startOffset }).map((_, idx) => (
          <span key={`empty-${idx}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
          const iso = jalaliToIso({ jy: view.jy, jm: view.jm, jd: day });
          if (!iso) return <span key={day} />;
          const disabled = !!(max && iso > max);
          const isSelected = value.slice(0, 10) === iso;
          const isToday = today === iso;
          return (
            <button
              key={day}
              type="button"
              disabled={disabled}
              onClick={() => {
                onSelect(iso);
                onClose();
              }}
              className={`h-8 rounded-lg num transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                isSelected
                  ? 'bg-sx-brand text-sx-on-brand font-semibold'
                  : isToday
                    ? 'border border-sx-accent/60 text-sx-accent hover:bg-sx-raised'
                    : 'text-sx-text hover:bg-sx-raised'
              }`}
            >
              {faDigits(String(day))}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between border-t border-sx-border pt-2">
        <button
          type="button"
          onClick={() => {
            onSelect(today);
            onClose();
          }}
          className="text-xs text-sx-accent hover:underline"
        >
          رفتن به امروز
        </button>
        <button type="button" onClick={onClose} className="text-xs text-sx-muted hover:text-sx-text">
          بستن
        </button>
      </div>
    </div>
  );
}

/** Date field in the Jalali calendar, with an interactive calendar popover, «امروز» shortcut, and Gregorian date under it. */
export function DateField({ label, value, onChange, help, hint, error, max }: DateFieldProps) {
  const id = useId();
  const [bad, setBad] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const late = !!(max && value && value > max);
  const shown = bad ? DATE_FORMAT_ERROR : late ? `این تاریخ بعد از ${formatDate(max!)} است.` : error;
  return (
    <Shell label={label} help={help} hint={hint} error={shown} htmlFor={id} note={value ? dateNote(value) : 'تقویم شمسی'}>
      <div className="relative flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <JalaliInput id={id} value={value} invalid={!!shown} onChange={onChange} onBad={setBad} />
        </div>
        <button
          type="button"
          onClick={() => setCalOpen((o) => !o)}
          aria-expanded={calOpen}
          aria-label="باز کردن تقویم شمسی"
          title="تقویم شمسی"
          className="tap shrink-0 grid place-items-center rounded-md px-2 min-h-11 text-sx-muted hover:text-sx-accent hover:bg-elevated transition-colors"
        >
          <Calendar size={16} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => {
            setBad(false);
            setCalOpen(false);
            onChange(todayIso());
          }}
          className="tap shrink-0 rounded-md px-2 min-h-11 text-sm text-accent hover:bg-elevated"
        >
          امروز
        </button>
        {calOpen && (
          <JalaliCalendarPopover
            value={value}
            max={max}
            onSelect={(iso) => {
              setBad(false);
              onChange(iso);
            }}
            onClose={() => setCalOpen(false)}
          />
        )}
      </div>
    </Shell>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** ISO instant → the viewer's local «yyyy-mm-dd» and «HH:MM». */
function localParts(iso: string): { day: string; time: string } {
  const d = new Date(iso);
  if (!iso || !Number.isFinite(d.getTime())) return { day: '', time: '' };
  return { day: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
}
function fromLocalParts(day: string, time: string): string {
  if (!day) return '';
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = (time || '00:00').split(':').map(Number);
  const t = new Date(y, m - 1, d, h || 0, min || 0);
  return Number.isFinite(t.getTime()) ? t.toISOString() : '';
}

/**
 * Date (Jalali: day, month, year) and clock time, for an instant stored as ISO (UTC).
 * Only the controls — the caller keeps its own label and messages; `id` goes to the date.
 */
export function DateTimeInputs({ id, value, onChange, invalid, onBadDate }: { id?: string; value: string; onChange: (iso: string) => void; invalid?: boolean; onBadDate?: (bad: boolean) => void }) {
  const { day, time } = localParts(value);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
      <JalaliInput id={id} value={day} invalid={invalid} onChange={(d) => onChange(fromLocalParts(d, time))} onBad={onBadDate} />
      <input
        type="time"
        dir="ltr"
        aria-label="ساعت"
        value={time}
        onChange={(e) => onChange(fromLocalParts(day, e.target.value))}
        className={`${controlBase}${border(invalid ? 'x' : undefined)} num`}
      />
    </div>
  );
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  help?: ReactNode;
  hint?: string;
}

export function SelectField<T extends string>({ label, value, onChange, options, help, hint }: SelectFieldProps<T>) {
  const id = useId();
  return (
    <Shell label={label} help={help} hint={hint} htmlFor={id}>
      <div className="relative">
        <select id={id} className={`${controlBase} border-control appearance-none pl-8`} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden />
      </div>
    </Shell>
  );
}
