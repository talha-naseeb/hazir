import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from 'lucide-react';
import { cn } from './cn';
import {
  addDaysISO,
  addMonthsISO,
  formatChipHint,
  formatDisplayDate,
  formatMonthDisplay,
  hijriLabel,
  isDateDisabled,
  isValidISODate,
  joinDateTime,
  monthGrid,
  monthLabel,
  normalizeTime,
  parseISODate,
  parseMonthValue,
  QUICK_TIME_CHIPS,
  rangeDayCount,
  rangePreset,
  shiftTime,
  splitDateTime,
  toMonthValue,
  todayISO,
  weekdayHeaders,
  type RangePresetName,
} from '../../utils/datePicker';

/**
 * Hazir date-picker family — Designs A/B/C approved by Talha 2026-12-31
 * (D, the mobile bottom sheet, is deferred). Hand-rolled, no new
 * dependency; popovers follow the shared Select pattern (portal, fixed
 * coords, RTL-aware, Esc / outside-click close). Every component emits
 * exactly the string the native input it replaces emitted.
 */

const triggerClassName =
  'flex h-[38px] w-full items-center gap-2 rounded-lg border border-line bg-surface-card px-3 text-start text-xs sm:text-[13px] text-ink-primary transition-colors hover:border-brand-500/50 dark:hover:border-brand-400/50 focus-visible:outline-none focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-600/20 dark:focus-visible:border-brand-400 dark:focus-visible:ring-brand-400/25 disabled:opacity-60 disabled:cursor-not-allowed';
const popoverClassName =
  'z-[90] rounded-2xl border border-line bg-surface-card p-3 shadow-xl shadow-brand-900/10 dark:shadow-black/40';
const chipClassName =
  'flex w-full items-center justify-between gap-3 rounded-full border border-line bg-surface-subtle/60 px-3.5 py-2 text-xs font-semibold text-ink-primary transition-colors hover:border-brand-500/60 hover:bg-brand-100 dark:hover:bg-brand-600/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30';
const navyButtonClassName =
  'rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 disabled:opacity-50 dark:bg-brand-500 dark:hover:bg-brand-400 dark:text-brand-900';
const ghostButtonClassName =
  'rounded-lg border border-line px-4 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30';

interface PopoverCoords {
  left: number;
  top?: number;
  bottom?: number;
}

function usePopover(open: boolean, width: number, close: () => void) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<PopoverCoords>({ left: 8, top: 8 });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth || 1024;
    const viewportH = window.innerHeight || 768;
    const popoverW = Math.min(width, viewportW - 16);
    const isRtl = document.documentElement.dir === 'rtl';
    const rawLeft = isRtl ? rect.right - popoverW : rect.left;
    const left = Math.max(8, Math.min(viewportW - popoverW - 8, rawLeft));
    const estimatedH = popoverRef.current?.offsetHeight || 360;
    const spaceBelow = viewportH - rect.bottom;
    if (spaceBelow < estimatedH + 12 && rect.top > spaceBelow) {
      setCoords({ left, bottom: Math.max(8, viewportH - rect.top + 6) });
    } else {
      setCoords({ left, top: rect.bottom + 6 });
    }
  }, [width]);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, close, updatePosition]);

  return { triggerRef, popoverRef, coords };
}

interface CalendarMonthProps {
  year: number;
  month: number;
  isArabic: boolean;
  selected?: string;
  rangeStart?: string;
  rangeEnd?: string;
  focusedIso: string;
  min?: string;
  max?: string;
  disabledDates?: readonly string[];
  showNav?: boolean;
  onNavigate?: (deltaMonths: number) => void;
  onSelect: (iso: string) => void;
  onFocusDate: (iso: string) => void;
  onHoverDate?: (iso: string) => void;
}

const CalendarMonth: React.FC<CalendarMonthProps> = ({
  year,
  month,
  isArabic,
  selected,
  rangeStart,
  rangeEnd,
  focusedIso,
  min,
  max,
  disabledDates,
  showNav = true,
  onNavigate,
  onSelect,
  onFocusDate,
  onHoverDate,
}) => {
  const cells = useMemo(() => monthGrid(year, month), [year, month]);
  const today = todayISO();
  const PrevIcon = isArabic ? ChevronRight : ChevronLeft;
  const NextIcon = isArabic ? ChevronLeft : ChevronRight;

  const handleKeyDown = (event: React.KeyboardEvent, iso: string) => {
    const rtlFlip = isArabic ? -1 : 1;
    let next: string | null = null;
    switch (event.key) {
      case 'ArrowLeft':
        next = addDaysISO(iso, -1 * rtlFlip);
        break;
      case 'ArrowRight':
        next = addDaysISO(iso, 1 * rtlFlip);
        break;
      case 'ArrowUp':
        next = addDaysISO(iso, -7);
        break;
      case 'ArrowDown':
        next = addDaysISO(iso, 7);
        break;
      case 'PageUp':
        next = addMonthsISO(iso, -1);
        break;
      case 'PageDown':
        next = addMonthsISO(iso, 1);
        break;
      case 'Home':
        next = addDaysISO(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
        break;
      case 'End':
        next = addDaysISO(iso, 6 - ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
        break;
      default:
        return;
    }
    event.preventDefault();
    onFocusDate(next);
  };

  return (
    <div className="w-[252px] shrink-0">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-[13px] font-bold text-ink-primary">
          {monthLabel(year, month, isArabic)}
        </span>
        {showNav && onNavigate && (
          <span className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label={isArabic ? 'الشهر السابق' : 'Previous month'}
              onClick={() => onNavigate(-1)}
              className="rounded-md p-1 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
            >
              <PrevIcon size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={isArabic ? 'الشهر التالي' : 'Next month'}
              onClick={() => onNavigate(1)}
              className="rounded-md p-1 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
            >
              <NextIcon size={15} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      <div className="grid grid-cols-7" aria-hidden="true">
        {weekdayHeaders(isArabic).map((label, index) => (
          <span
            key={label}
            className={cn(
              'py-1 text-center text-[10px] font-semibold',
              index === 4 || index === 5
                ? 'text-ink-muted/70'
                : 'text-ink-muted',
            )}
          >
            {isArabic ? label.slice(0, 4) : label}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7" role="grid" aria-label={monthLabel(year, month, isArabic)}>
        {cells.map((cell) => {
          const disabled = isDateDisabled(cell.iso, { min, max, disabledDates });
          const isSelected = selected === cell.iso;
          const isEndpoint =
            cell.iso === rangeStart || cell.iso === rangeEnd;
          const inRange =
            Boolean(rangeStart && rangeEnd) &&
            cell.iso > (rangeStart as string) &&
            cell.iso < (rangeEnd as string);
          const isToday = cell.iso === today;
          return (
            <button
              key={cell.iso}
              type="button"
              role="gridcell"
              data-iso={cell.iso}
              disabled={disabled}
              tabIndex={cell.iso === focusedIso ? 0 : -1}
              aria-label={formatDisplayDate(cell.iso, isArabic)}
              aria-selected={isSelected || isEndpoint || undefined}
              onClick={() => onSelect(cell.iso)}
              onFocus={() => onFocusDate(cell.iso)}
              onMouseEnter={() => onHoverDate?.(cell.iso)}
              onKeyDown={(event) => handleKeyDown(event, cell.iso)}
              className={cn(
                'relative flex h-9 items-center justify-center text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60',
                inRange && 'bg-brand-100 dark:bg-brand-600/40',
                !inRange && 'rounded-full',
                (isSelected || isEndpoint) &&
                  'rounded-full bg-brand-700 font-bold text-white hover:bg-brand-700 dark:bg-brand-400 dark:text-brand-900 dark:hover:bg-brand-400',
                !isSelected &&
                  !isEndpoint &&
                  !disabled &&
                  'hover:bg-surface-subtle',
                !cell.inMonth && 'text-ink-muted/50',
                cell.inMonth &&
                  cell.isWeekend &&
                  !isSelected &&
                  !isEndpoint &&
                  'text-ink-muted/80',
                cell.inMonth &&
                  !cell.isWeekend &&
                  !isSelected &&
                  !isEndpoint &&
                  'text-ink-primary',
                disabled && 'cursor-not-allowed opacity-35',
              )}
            >
              <span
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full',
                  isToday &&
                    !isSelected &&
                    !isEndpoint &&
                    'ring-1 ring-inset ring-brand-600 dark:ring-brand-400 font-bold',
                )}
              >
                {cell.day}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/** Focuses the roving day button inside a popover after keyboard moves. */
function useRovingFocus(
  open: boolean,
  focusedIso: string,
  popoverRef: React.RefObject<HTMLDivElement>,
) {
  const keyboardMoveRef = useRef(false);
  useEffect(() => {
    if (!open || !keyboardMoveRef.current) return;
    keyboardMoveRef.current = false;
    popoverRef.current
      ?.querySelector<HTMLButtonElement>(`[data-iso="${focusedIso}"]`)
      ?.focus();
  }, [open, focusedIso, popoverRef]);
  return keyboardMoveRef;
}

function viewMonthOf(iso: string): { year: number; month: number } {
  const parts = parseISODate(iso) ?? parseISODate(todayISO());
  return { year: parts?.year ?? 2026, month: parts?.month ?? 0 };
}

function shiftView(
  view: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const total = view.year * 12 + view.month + delta;
  const year = Math.floor(total / 12);
  return { year, month: total - year * 12 };
}

interface TriggerProps {
  id?: string;
  label: string;
  placeholder: string;
  icon: 'calendar' | 'clock';
  disabled?: boolean;
  clearable?: boolean;
  hasValue: boolean;
  isArabic: boolean;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  className?: string;
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
  triggerRef: React.RefObject<HTMLButtonElement>;
}

const PickerTrigger: React.FC<TriggerProps> = ({
  id,
  label,
  placeholder,
  icon,
  disabled,
  clearable,
  hasValue,
  isArabic,
  ariaLabel,
  ariaInvalid,
  className,
  open,
  onToggle,
  onClear,
  triggerRef,
}) => (
  <span className={cn('relative block w-full', className)}>
    <button
      ref={triggerRef}
      id={id}
      type="button"
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid || undefined}
      onClick={onToggle}
      className={cn(
        triggerClassName,
        open &&
          'border-brand-600 ring-2 ring-brand-600/20 dark:border-brand-400 dark:ring-brand-400/25',
        ariaInvalid && 'border-rose-500 dark:border-rose-400',
      )}
    >
      {icon === 'calendar' ? (
        <Calendar size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
      ) : (
        <Clock size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
      )}
      <span
        className={cn(
          'min-w-0 flex-1 truncate tabular-nums',
          hasValue ? 'font-semibold' : 'text-ink-muted',
        )}
      >
        {hasValue ? label : placeholder}
      </span>
      <ChevronDown
        size={14}
        className={cn('shrink-0 text-ink-muted transition-transform', open && 'rotate-180')}
        aria-hidden="true"
      />
    </button>
    {clearable && hasValue && !disabled && (
      <button
        type="button"
        aria-label={isArabic ? 'مسح' : 'Clear'}
        onClick={onClear}
        className="absolute end-7 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
      >
        <X size={13} aria-hidden="true" />
      </button>
    )}
  </span>
);

// ── A: single date ───────────────────────────────────────────────────────

export interface DatePickerProps {
  value: string; // yyyy-mm-dd or ''
  onChange: (value: string) => void;
  isArabic?: boolean;
  id?: string;
  min?: string;
  max?: string;
  disabledDates?: readonly string[];
  disabled?: boolean;
  clearable?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  className?: string;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  isArabic = false,
  id,
  min,
  max,
  disabledDates,
  disabled,
  clearable,
  placeholder,
  ariaLabel,
  ariaInvalid,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => viewMonthOf(value));
  const [focusedIso, setFocusedIso] = useState(
    () => (isValidISODate(value) ? value : todayISO()),
  );
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, coords } = usePopover(open, 452, close);
  const keyboardMoveRef = useRovingFocus(open, focusedIso, popoverRef);

  const openPicker = () => {
    if (disabled) return;
    const anchorIso = isValidISODate(value) ? value : todayISO();
    setView(viewMonthOf(anchorIso));
    setFocusedIso(anchorIso);
    setOpen((prev) => !prev);
  };

  const pick = (iso: string) => {
    if (isDateDisabled(iso, { min, max, disabledDates })) return;
    onChange(iso);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const today = todayISO();
  const quickChips = [
    { label: isArabic ? 'اليوم' : 'Today', iso: today },
    { label: isArabic ? 'غداً' : 'Tomorrow', iso: addDaysISO(today, 1) },
    { label: isArabic ? 'الأسبوع القادم' : 'Next week', iso: addDaysISO(today, 7) },
    { label: isArabic ? 'الشهر القادم' : 'Next month', iso: addMonthsISO(today, 1) },
  ];

  return (
    <>
      <PickerTrigger
        id={id}
        label={formatDisplayDate(value, isArabic)}
        placeholder={placeholder ?? (isArabic ? 'اختر التاريخ' : 'Select date')}
        icon="calendar"
        disabled={disabled}
        clearable={clearable}
        hasValue={isValidISODate(value)}
        isArabic={isArabic}
        ariaLabel={ariaLabel}
        ariaInvalid={ariaInvalid}
        className={className}
        open={open}
        onToggle={openPicker}
        onClear={() => onChange('')}
        triggerRef={triggerRef}
      />
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ?? (isArabic ? 'اختر التاريخ' : 'Select date')}
            className={cn(popoverClassName, 'fixed flex max-w-[calc(100vw-16px)] gap-3 overflow-x-auto')}
            style={{ left: coords.left, top: coords.top, bottom: coords.bottom }}
          >
            <CalendarMonth
              year={view.year}
              month={view.month}
              isArabic={isArabic}
              selected={value}
              focusedIso={focusedIso}
              min={min}
              max={max}
              disabledDates={disabledDates}
              onNavigate={(delta) => setView((prev) => shiftView(prev, delta))}
              onSelect={pick}
              onFocusDate={(iso) => {
                keyboardMoveRef.current = true;
                setFocusedIso(iso);
                setView(viewMonthOf(iso));
              }}
            />
            <div className="flex w-[168px] shrink-0 flex-col justify-center gap-2">
              {quickChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isDateDisabled(chip.iso, { min, max, disabledDates })}
                  onClick={() => pick(chip.iso)}
                  className={cn(chipClassName, 'disabled:cursor-not-allowed disabled:opacity-40')}
                >
                  <span>{chip.label}</span>
                  <span className="font-normal text-ink-muted tabular-nums">
                    {formatChipHint(chip.iso, isArabic)}
                  </span>
                </button>
              ))}
              <p className="px-1 pt-1 text-[10px] text-ink-muted">
                {isArabic ? 'عطلة الجمعة–السبت مخففة' : 'Weekend Fri–Sat muted'}
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

// ── B: date range ────────────────────────────────────────────────────────

export interface DateRangePickerProps {
  start: string; // yyyy-mm-dd or ''
  end: string;
  onChange: (start: string, end: string) => void;
  isArabic?: boolean;
  id?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  clearable?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  start,
  end,
  onChange,
  isArabic = false,
  id,
  min,
  max,
  disabled,
  clearable,
  placeholder,
  ariaLabel,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(start);
  const [draftEnd, setDraftEnd] = useState(end);
  const [preset, setPreset] = useState<RangePresetName | 'custom'>('custom');
  const [view, setView] = useState(() => viewMonthOf(start));
  const [focusedIso, setFocusedIso] = useState(
    () => (isValidISODate(start) ? start : todayISO()),
  );
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, coords } = usePopover(open, 680, close);
  const keyboardMoveRef = useRovingFocus(open, focusedIso, popoverRef);

  const openPicker = () => {
    if (disabled) return;
    setDraftStart(start);
    setDraftEnd(end);
    setPreset('custom');
    const anchorIso = isValidISODate(start) ? start : todayISO();
    setView(viewMonthOf(anchorIso));
    setFocusedIso(anchorIso);
    setOpen((prev) => !prev);
  };

  const pickDay = (iso: string) => {
    if (isDateDisabled(iso, { min, max })) return;
    setPreset('custom');
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(iso);
      setDraftEnd('');
    } else if (iso < draftStart) {
      setDraftEnd(draftStart);
      setDraftStart(iso);
    } else {
      setDraftEnd(iso);
    }
  };

  const applyPreset = (name: RangePresetName) => {
    const range = rangePreset(name, todayISO());
    setPreset(name);
    setDraftStart(range.start);
    setDraftEnd(range.end);
    setView(viewMonthOf(range.start));
  };

  const dayCount = rangeDayCount(draftStart, draftEnd);
  const hasValue = isValidISODate(start) && isValidISODate(end);
  const secondView = shiftView(view, 1);

  const presets: Array<{ name: RangePresetName | 'custom'; label: string }> = [
    { name: 'last7', label: isArabic ? 'آخر ٧ أيام' : 'Last 7 days' },
    { name: 'last30', label: isArabic ? 'آخر ٣٠ يوماً' : 'Last 30 days' },
    { name: 'thisMonth', label: isArabic ? 'هذا الشهر' : 'This month' },
    { name: 'lastMonth', label: isArabic ? 'الشهر الماضي' : 'Last month' },
    { name: 'custom', label: isArabic ? 'مخصص' : 'Custom' },
  ];

  const calendarProps = {
    isArabic,
    rangeStart: draftStart,
    rangeEnd: draftEnd,
    focusedIso,
    min,
    max,
    onSelect: pickDay,
    onFocusDate: (iso: string) => {
      keyboardMoveRef.current = true;
      setFocusedIso(iso);
    },
  };

  return (
    <>
      <PickerTrigger
        id={id}
        label={
          hasValue
            ? `${formatDisplayDate(start, isArabic)} → ${formatDisplayDate(end, isArabic)}`
            : ''
        }
        placeholder={
          placeholder ?? (isArabic ? 'اختر الفترة' : 'Select period')
        }
        icon="calendar"
        disabled={disabled}
        clearable={clearable}
        hasValue={hasValue}
        isArabic={isArabic}
        ariaLabel={ariaLabel}
        className={className}
        open={open}
        onToggle={openPicker}
        onClear={() => onChange('', '')}
        triggerRef={triggerRef}
      />
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ?? (isArabic ? 'اختر الفترة' : 'Select period')}
            className={cn(popoverClassName, 'fixed max-w-[calc(100vw-16px)] overflow-x-auto')}
            style={{ left: coords.left, top: coords.top, bottom: coords.bottom }}
          >
            <div className="flex gap-4">
              <div className="flex w-[128px] shrink-0 flex-col gap-1 pt-7">
                {presets.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    aria-pressed={preset === item.name}
                    onClick={() => {
                      if (item.name === 'custom') {
                        setPreset('custom');
                      } else {
                        applyPreset(item.name);
                      }
                    }}
                    className={cn(
                      'rounded-lg px-3 py-2 text-start text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30',
                      preset === item.name
                        ? 'bg-brand-700 text-white dark:bg-brand-400 dark:text-brand-900'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-4">
                <CalendarMonth
                  {...calendarProps}
                  year={view.year}
                  month={view.month}
                  onNavigate={(delta) => setView((prev) => shiftView(prev, delta))}
                />
                <CalendarMonth
                  {...calendarProps}
                  year={secondView.year}
                  month={secondView.month}
                  onNavigate={(delta) => setView((prev) => shiftView(prev, delta))}
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
              <span className="me-auto text-xs font-semibold text-ink-primary tabular-nums">
                {draftStart && draftEnd
                  ? `${formatDisplayDate(draftStart, isArabic)} → ${formatDisplayDate(draftEnd, isArabic)} · ${dayCount} ${isArabic ? 'يوم' : dayCount === 1 ? 'day' : 'days'}`
                  : draftStart
                    ? `${formatDisplayDate(draftStart, isArabic)} → …`
                    : isArabic
                      ? 'اختر تاريخ البداية'
                      : 'Pick a start date'}
              </span>
              <button type="button" className={ghostButtonClassName} onClick={close}>
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className={navyButtonClassName}
                disabled={!draftStart || !draftEnd}
                onClick={() => {
                  onChange(draftStart, draftEnd);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                {isArabic ? 'تطبيق' : 'Apply'}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

// ── Month period (yyyy-mm) — A-family variant for payroll periods ───────

export interface MonthPickerProps {
  value: string; // yyyy-mm or ''
  onChange: (value: string) => void;
  isArabic?: boolean;
  id?: string;
  disabled?: boolean;
  clearable?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export const MonthPicker: React.FC<MonthPickerProps> = ({
  value,
  onChange,
  isArabic = false,
  id,
  disabled,
  clearable,
  placeholder,
  ariaLabel,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const parsed = parseMonthValue(value);
  const [year, setYear] = useState(
    () => parsed?.year ?? new Date().getFullYear(),
  );
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, coords } = usePopover(open, 288, close);
  const PrevIcon = isArabic ? ChevronRight : ChevronLeft;
  const NextIcon = isArabic ? ChevronLeft : ChevronRight;
  const now = new Date();

  return (
    <>
      <PickerTrigger
        id={id}
        label={formatMonthDisplay(value, isArabic)}
        placeholder={placeholder ?? (isArabic ? 'اختر الشهر' : 'Select month')}
        icon="calendar"
        disabled={disabled}
        clearable={clearable}
        hasValue={Boolean(parsed)}
        isArabic={isArabic}
        ariaLabel={ariaLabel}
        className={className}
        open={open}
        onToggle={() => {
          if (disabled) return;
          setYear(parsed?.year ?? new Date().getFullYear());
          setOpen((prev) => !prev);
        }}
        onClear={() => onChange('')}
        triggerRef={triggerRef}
      />
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ?? (isArabic ? 'اختر الشهر' : 'Select month')}
            className={cn(popoverClassName, 'fixed w-[288px] max-w-[calc(100vw-16px)]')}
            style={{ left: coords.left, top: coords.top, bottom: coords.bottom }}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <button
                type="button"
                aria-label={isArabic ? 'السنة السابقة' : 'Previous year'}
                onClick={() => setYear((prev) => prev - 1)}
                className="rounded-md p-1 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
              >
                <PrevIcon size={15} aria-hidden="true" />
              </button>
              <span className="text-[13px] font-bold text-ink-primary tabular-nums">
                {year}
              </span>
              <button
                type="button"
                aria-label={isArabic ? 'السنة التالية' : 'Next year'}
                onClick={() => setYear((prev) => prev + 1)}
                className="rounded-md p-1 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
              >
                <NextIcon size={15} aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {Array.from({ length: 12 }, (_, month) => {
                const monthValue = toMonthValue(year, month);
                const isSelected = monthValue === value;
                const isCurrent =
                  year === now.getFullYear() && month === now.getMonth();
                return (
                  <button
                    key={monthValue}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      onChange(monthValue);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={cn(
                      'rounded-lg px-2 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30',
                      isSelected
                        ? 'bg-brand-700 text-white dark:bg-brand-400 dark:text-brand-900'
                        : 'text-ink-primary hover:bg-surface-subtle',
                      isCurrent && !isSelected &&
                        'ring-1 ring-inset ring-brand-600 dark:ring-brand-400',
                    )}
                  >
                    {monthLabel(year, month, isArabic).replace(` ${year}`, '')}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

// ── C: calendar + time (datetime) and the shift-time variant ────────────

interface TimeSelectorProps {
  time: string;
  isArabic: boolean;
  onChange: (time: string) => void;
}

const TimeSelector: React.FC<TimeSelectorProps> = ({ time, isArabic, onChange }) => {
  const [draft, setDraft] = useState(time);
  useEffect(() => setDraft(time), [time]);

  const commitDraft = () => {
    const normalized = normalizeTime(draft);
    if (normalized) {
      onChange(normalized);
      setDraft(normalized);
    } else {
      setDraft(time);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={isArabic ? 'قبل ١٥ دقيقة' : '15 minutes earlier'}
          onClick={() => onChange(shiftTime(time, -15))}
          className="rounded-lg border border-line px-2 py-2 text-xs font-bold text-ink-secondary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
        >
          −15
        </button>
        <input
          type="text"
          inputMode="numeric"
          aria-label={isArabic ? 'الوقت' : 'Time'}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commitDraft();
            }
          }}
          placeholder="09:00"
          className="h-[42px] w-[92px] rounded-lg border-2 border-brand-700 bg-surface-card text-center text-lg font-bold text-ink-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30 dark:border-brand-400"
        />
        <button
          type="button"
          aria-label={isArabic ? 'بعد ١٥ دقيقة' : '15 minutes later'}
          onClick={() => onChange(shiftTime(time, 15))}
          className="rounded-lg border border-line px-2 py-2 text-xs font-bold text-ink-secondary transition-colors hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30"
        >
          +15
        </button>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {QUICK_TIME_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            aria-pressed={time === chip}
            onClick={() => onChange(chip)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/30',
              time === chip
                ? 'border-brand-700 bg-brand-700 text-white dark:border-brand-400 dark:bg-brand-400 dark:text-brand-900'
                : 'border-line bg-surface-subtle/60 text-ink-primary hover:border-brand-500/60',
            )}
          >
            {chip}
          </button>
        ))}
      </div>
    </div>
  );
};

export interface DateTimePickerProps {
  value: string; // yyyy-mm-ddTHH:mm or ''
  onChange: (value: string) => void;
  isArabic?: boolean;
  id?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  clearable?: boolean;
  showHijri?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  value,
  onChange,
  isArabic = false,
  id,
  min,
  max,
  disabled,
  clearable,
  showHijri = true,
  placeholder,
  ariaLabel,
  className,
}) => {
  const initial = splitDateTime(value);
  const [open, setOpen] = useState(false);
  const [draftDate, setDraftDate] = useState(initial.date || todayISO());
  const [draftTime, setDraftTime] = useState(initial.time);
  const [view, setView] = useState(() => viewMonthOf(initial.date));
  const [focusedIso, setFocusedIso] = useState(initial.date || todayISO());
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, coords } = usePopover(open, 500, close);
  const keyboardMoveRef = useRovingFocus(open, focusedIso, popoverRef);
  const hijri = showHijri ? hijriLabel(draftDate, isArabic) : '';

  return (
    <>
      <PickerTrigger
        id={id}
        label={
          initial.date
            ? `${formatDisplayDate(initial.date, isArabic)} · ${initial.time}`
            : ''
        }
        placeholder={placeholder ?? (isArabic ? 'اختر التاريخ والوقت' : 'Select date & time')}
        icon="calendar"
        disabled={disabled}
        clearable={clearable}
        hasValue={Boolean(initial.date)}
        isArabic={isArabic}
        ariaLabel={ariaLabel}
        className={className}
        open={open}
        onToggle={() => {
          if (disabled) return;
          const parts = splitDateTime(value);
          const date = parts.date || todayISO();
          setDraftDate(date);
          setDraftTime(parts.time);
          setView(viewMonthOf(date));
          setFocusedIso(date);
          setOpen((prev) => !prev);
        }}
        onClear={() => onChange('')}
        triggerRef={triggerRef}
      />
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ?? (isArabic ? 'اختر التاريخ والوقت' : 'Select date & time')}
            className={cn(popoverClassName, 'fixed flex max-w-[calc(100vw-16px)] gap-4 overflow-x-auto')}
            style={{ left: coords.left, top: coords.top, bottom: coords.bottom }}
          >
            <CalendarMonth
              year={view.year}
              month={view.month}
              isArabic={isArabic}
              selected={draftDate}
              focusedIso={focusedIso}
              min={min}
              max={max}
              onNavigate={(delta) => setView((prev) => shiftView(prev, delta))}
              onSelect={(iso) => {
                setDraftDate(iso);
                setFocusedIso(iso);
              }}
              onFocusDate={(iso) => {
                keyboardMoveRef.current = true;
                setFocusedIso(iso);
                setView(viewMonthOf(iso));
              }}
            />
            <div className="flex w-[196px] shrink-0 flex-col">
              <span className="mb-1.5 text-xs font-medium text-ink-secondary">
                {isArabic ? 'الوقت' : 'Time'}
              </span>
              <TimeSelector time={draftTime} isArabic={isArabic} onChange={setDraftTime} />
              <div className="mt-3 rounded-xl bg-surface-subtle/70 px-3 py-2.5">
                <p className="text-xs font-bold text-ink-primary">
                  {formatDisplayDate(draftDate, isArabic)}
                </p>
                {hijri && <p className="mt-0.5 text-[11px] text-ink-muted">{hijri}</p>}
              </div>
              <button
                type="button"
                className={cn(navyButtonClassName, 'mt-3 w-full py-2.5')}
                onClick={() => {
                  onChange(joinDateTime(draftDate, draftTime));
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                {isArabic ? 'تأكيد' : 'Confirm'}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

export interface ShiftTimePickerProps {
  value: string; // HH:mm
  onChange: (value: string) => void;
  isArabic?: boolean;
  id?: string;
  disabled?: boolean;
  showHijri?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Design C applied to shifts: shift records carry start/end times only
 * (no calendar date), so this keeps the HH:mm value exactly and brings
 * C's time selector, quick chips and Hijri secondary line.
 */
export const ShiftTimePicker: React.FC<ShiftTimePickerProps> = ({
  value,
  onChange,
  isArabic = false,
  id,
  disabled,
  showHijri = true,
  ariaLabel,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [draftTime, setDraftTime] = useState(normalizeTime(value) ?? '09:00');
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, coords } = usePopover(open, 268, close);
  const today = todayISO();
  const hijri = showHijri ? hijriLabel(today, isArabic) : '';

  return (
    <>
      <PickerTrigger
        id={id}
        label={normalizeTime(value) ?? value}
        placeholder="09:00"
        icon="clock"
        disabled={disabled}
        hasValue={Boolean(normalizeTime(value))}
        isArabic={isArabic}
        ariaLabel={ariaLabel}
        className={className}
        open={open}
        onToggle={() => {
          if (disabled) return;
          setDraftTime(normalizeTime(value) ?? '09:00');
          setOpen((prev) => !prev);
        }}
        onClear={() => undefined}
        triggerRef={triggerRef}
      />
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={ariaLabel ?? (isArabic ? 'وقت الوردية' : 'Shift time')}
            className={cn(popoverClassName, 'fixed w-[268px] max-w-[calc(100vw-16px)]')}
            style={{ left: coords.left, top: coords.top, bottom: coords.bottom }}
          >
            <span className="mb-1.5 block text-xs font-medium text-ink-secondary">
              {ariaLabel ?? (isArabic ? 'وقت الوردية' : 'Shift time')}
            </span>
            <TimeSelector time={draftTime} isArabic={isArabic} onChange={setDraftTime} />
            <div className="mt-3 rounded-xl bg-surface-subtle/70 px-3 py-2.5">
              <p className="text-xs font-bold text-ink-primary">
                {formatDisplayDate(today, isArabic)}
              </p>
              {hijri && <p className="mt-0.5 text-[11px] text-ink-muted">{hijri}</p>}
            </div>
            <button
              type="button"
              className={cn(navyButtonClassName, 'mt-3 w-full py-2.5')}
              onClick={() => {
                onChange(draftTime);
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              {isArabic ? 'تأكيد الوردية' : 'Confirm shift'}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
};

