import React, {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { nextTabIndex } from '../../utils/pillTabs';
import { cn } from './cn';

/**
 * Shared pill tab bar (Payroll P-B + Company Settings S-C): a white/dark
 * rounded-full track with a navy sliding indicator, one panel visible at
 * a time. The indicator is measured from the active button's physical
 * offset, so it lands correctly in LTR and RTL (where the flex row starts
 * from the right) and while the track scrolls horizontally on mobile.
 *
 * Keyboard: Arrow keys move + activate (direction flips in RTL),
 * Home/End jump to first/last; roving tabindex keeps one tab stop.
 * Reduced motion: the global prefers-reduced-motion rule collapses the
 * indicator transition, and programmatic scrolling becomes instant.
 */

export interface PillTabItem<T extends string> {
  id: T;
  label: React.ReactNode;
  icon?: LucideIcon;
  /** Optional real count pill (e.g. pending claims); omit when zero. */
  badge?: React.ReactNode;
}

export interface PillTabsProps<T extends string> {
  tabs: readonly PillTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Prefix for tab/panel ids: `${idPrefix}-tab-${id}` / `-panel-${id}`. */
  idPrefix: string;
  ariaLabel: string;
  isRtl?: boolean;
  /** Stick under the app header (h-14) while the panel scrolls. */
  sticky?: boolean;
  size?: 'md' | 'sm';
  /** False for filter-style tab rows whose content is not a PillTabPanel. */
  controlsPanels?: boolean;
  className?: string;
}

interface IndicatorBox {
  left: number;
  width: number;
}

export function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
  idPrefix,
  ariaLabel,
  isRtl = false,
  sticky = false,
  size = 'md',
  controlsPanels = true,
  className,
}: PillTabsProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef(new Map<T, HTMLButtonElement>());
  const [indicator, setIndicator] = useState<IndicatorBox | null>(null);
  const mountedRef = useRef(false);
  // Overflow affordance: fade + arrow on whichever side hides tabs, so
  // off-screen tabs (e.g. Payroll Integrations) are discoverable.
  const [edges, setEdges] = useState({ start: false, end: false });

  const updateEdges = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    const pos = Math.abs(track.scrollLeft);
    setEdges((prev) => {
      const next = { start: pos > 1, end: max - pos > 1 };
      return prev.start === next.start && prev.end === next.end
        ? prev
        : next;
    });
  }, []);

  const scrollTrack = useCallback(
    (direction: 'start' | 'end') => {
      const track = trackRef.current;
      if (!track) return;
      const amount = Math.max(160, track.clientWidth * 0.6);
      // Physical scrollLeft: toward inline-end is + in LTR, - in RTL.
      const endSign = isRtl ? -1 : 1;
      const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      track.scrollBy({
        left: (direction === 'end' ? endSign : -endSign) * amount,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [isRtl],
  );

  const measure = useCallback(() => {
    const button = buttonRefs.current.get(value);
    if (!button) return;
    setIndicator((prev) => {
      const next = { left: button.offsetLeft, width: button.offsetWidth };
      return prev && prev.left === next.left && prev.width === next.width
        ? prev
        : next;
    });
  }, [value]);

  // Measure before paint on mount/value/language change, and whenever the
  // track or a label resizes (viewport, font load, badge appearing).
  useLayoutEffect(() => {
    measure();
    updateEdges();
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      measure();
      updateEdges();
    });
    observer.observe(content);
    if (trackRef.current) observer.observe(trackRef.current);
    buttonRefs.current.forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [measure, tabs, isRtl, updateEdges]);

  // Keep the active tab in view inside the horizontally scrolling track
  // (mobile / many tabs). Skipped on first mount so landing on a deep
  // link never yanks the page scroll.
  useLayoutEffect(() => {
    const firstMount = !mountedRef.current;
    mountedRef.current = true;
    const track = trackRef.current;
    const button = buttonRefs.current.get(value);
    if (!track || !button) return;
    // offsetLeft is physical (from the content's left edge) in both
    // directions; scrollLeft is negative-going in RTL in most browsers,
    // so compare in physical coordinates via the content width.
    const contentWidth = contentRef.current?.scrollWidth ?? track.scrollWidth;
    const physicalScroll = isRtl
      ? contentWidth - track.clientWidth + track.scrollLeft
      : track.scrollLeft;
    const btnLeft = button.offsetLeft;
    const btnRight = btnLeft + button.offsetWidth;
    if (btnLeft >= physicalScroll && btnRight <= physicalScroll + track.clientWidth) {
      return;
    }
    const targetPhysical = Math.max(
      0,
      btnLeft - (track.clientWidth - button.offsetWidth) / 2,
    );
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({
      left: isRtl
        ? targetPhysical - (contentWidth - track.clientWidth)
        : targetPhysical,
      // First mount (deep link to a far tab): jump instantly inside the
      // track only — the page itself never scrolls.
      behavior: reducedMotion || firstMount ? 'auto' : 'smooth',
    });
  }, [value, isRtl]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const currentIndex = tabs.findIndex((tab) => tab.id === value);
    const nextIndex = nextTabIndex(currentIndex, tabs.length, event.key, isRtl);
    if (nextIndex === null) return;
    event.preventDefault();
    const next = tabs[nextIndex];
    if (!next) return;
    onChange(next.id);
    buttonRefs.current.get(next.id)?.focus();
  };

  return (
    <div
      className={cn(
        sticky &&
          'sticky top-14 z-20 -mx-1 bg-surface-canvas/85 px-1 py-2 backdrop-blur-md',
        className,
      )}
    >
      <div className="relative">
        {edges.start && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 start-1 z-20 w-10 rounded-s-full bg-gradient-to-r from-surface-card via-surface-card/85 to-transparent rtl:bg-gradient-to-l"
            />
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={() => scrollTrack('start')}
              className="absolute start-1.5 top-1/2 z-30 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-line bg-surface-card text-ink-secondary shadow-card transition-colors hover:text-ink-primary"
            >
              <ChevronLeft size={15} className="rtl:rotate-180" />
            </button>
          </>
        )}
        {edges.end && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 end-1 z-20 w-10 rounded-e-full bg-gradient-to-l from-surface-card via-surface-card/85 to-transparent rtl:bg-gradient-to-r"
            />
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={() => scrollTrack('end')}
              className="absolute end-1.5 top-1/2 z-30 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-line bg-surface-card text-ink-secondary shadow-card transition-colors hover:text-ink-primary"
            >
              <ChevronRight size={15} className="rtl:rotate-180" />
            </button>
          </>
        )}
        <div
          ref={trackRef}
          role="tablist"
          aria-label={ariaLabel}
          aria-orientation="horizontal"
          onKeyDown={handleKeyDown}
          onScroll={updateEdges}
          className="overflow-x-auto rounded-full border border-line bg-surface-card p-1 shadow-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
        <div ref={contentRef} className="relative flex w-max min-w-full items-center gap-1">
          <span
            aria-hidden="true"
            className={cn(
              'absolute inset-y-0 left-0 z-0 rounded-full bg-brand-600 shadow-sm transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none dark:bg-brand-400',
              indicator ? 'opacity-100' : 'opacity-0',
            )}
            style={{
              width: indicator?.width ?? 0,
              transform: `translateX(${indicator?.left ?? 0}px)`,
            }}
          />
          {tabs.map((tab) => {
            const active = tab.id === value;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  if (node) buttonRefs.current.set(tab.id, node);
                  else buttonRefs.current.delete(tab.id);
                }}
                type="button"
                role="tab"
                id={`${idPrefix}-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={
                  controlsPanels ? `${idPrefix}-panel-${tab.id}` : undefined
                }
                tabIndex={active ? 0 : -1}
                onClick={() => onChange(tab.id)}
                className={cn(
                  'relative z-10 inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1 focus-visible:ring-offset-surface-card dark:focus-visible:ring-brand-400 motion-reduce:transition-none',
                  size === 'sm'
                    ? 'min-h-[34px] px-3.5 py-1.5 text-xs'
                    : 'min-h-[38px] px-4 py-2 text-[13px]',
                  active
                    ? 'text-white dark:text-[#041122]'
                    : 'text-ink-secondary hover:text-ink-primary',
                )}
              >
                {Icon && <Icon size={14} aria-hidden="true" className="shrink-0" />}
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge !== null && (
                  <span
                    className={cn(
                      'inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums transition-colors duration-200 motion-reduce:transition-none',
                      active
                        ? 'bg-white/20 text-white dark:bg-[#041122]/15 dark:text-[#041122]'
                        : 'bg-surface-subtle text-ink-secondary',
                    )}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface PillTabPanelProps {
  idPrefix: string;
  tabId: string;
  className?: string;
  children: React.ReactNode;
}

/** Panel paired with a PillTabs tab via aria-controls / aria-labelledby. */
export const PillTabPanel: React.FC<PillTabPanelProps> = ({
  idPrefix,
  tabId,
  className,
  children,
}) => (
  <div
    role="tabpanel"
    id={`${idPrefix}-panel-${tabId}`}
    aria-labelledby={`${idPrefix}-tab-${tabId}`}
    tabIndex={0}
    className={cn(
      // No fill-mode: a fill-both fade keeps a stacking context on the
      // panel forever, trapping fixed drawers (z-50) under the sticky
      // pill tab bar (z-20). The fade must end and release the context.
      'animate-[fadeIn_180ms_ease-out] focus-visible:outline-none motion-reduce:animate-none',
      className,
    )}
  >
    {children}
  </div>
);
