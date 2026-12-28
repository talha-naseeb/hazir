import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from './cn';

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled: boolean;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  children?: React.ReactNode;
  triggerClassName?: string;
  menuClassName?: string;
}

interface MenuCoords {
  left: number;
  top?: number;
  bottom?: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  openUp: boolean;
}

function extractText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('');
  }
  if (React.isValidElement(node)) {
    return extractText((node.props as { children?: React.ReactNode }).children);
  }
  return '';
}

function collectOptions(children: React.ReactNode): SelectOptionItem[] {
  const options: SelectOptionItem[] = [];

  const visit = (node: React.ReactNode) => {
    React.Children.forEach(node, (child) => {
      if (child === null || child === undefined || typeof child === 'boolean') {
        return;
      }
      if (Array.isArray(child)) {
        visit(child);
        return;
      }
      if (!React.isValidElement(child)) {
        return;
      }
      if (child.type === React.Fragment) {
        visit((child.props as { children?: React.ReactNode }).children);
        return;
      }
      if (child.type === 'option') {
        const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement>;
        const label = extractText(props.children).trim() || String(props.value ?? '');
        const val = props.value !== undefined ? String(props.value) : label;
        options.push({
          value: val,
          label,
          disabled: Boolean(props.disabled),
        });
        return;
      }
      if (child.type === 'optgroup') {
        visit((child.props as { children?: React.ReactNode }).children);
      }
    });
  };

  visit(children);
  return options;
}

function findNextEnabledIndex(
  options: SelectOptionItem[],
  startIndex: number,
  direction: 1 | -1,
): number {
  if (options.length === 0) return -1;
  let idx = startIndex;
  for (let step = 0; step < options.length; step += 1) {
    idx = (idx + direction + options.length) % options.length;
    if (!options[idx].disabled) {
      return idx;
    }
  }
  return -1;
}

export const Select: React.FC<SelectProps> = ({
  id,
  name,
  value,
  defaultValue,
  onChange,
  disabled = false,
  required,
  className,
  triggerClassName,
  menuClassName,
  children,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-invalid': ariaInvalid,
  ...restSelectProps
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const nativeSelectRef = useRef<HTMLSelectElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeaheadRef = useRef<{ buffer: string; timer: number | null }>({
    buffer: '',
    timer: null,
  });

  const listboxId = useId();
  const options = useMemo(() => collectOptions(children), [children]);

  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return options[0]?.value ?? '';
  });

  const rawValue = isControlled ? String(value ?? '') : uncontrolledValue;
  const currentValue = useMemo(() => {
    if (options.some((opt) => opt.value === rawValue)) {
      return rawValue;
    }
    return options[0]?.value ?? rawValue;
  }, [options, rawValue]);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === currentValue),
    [options, currentValue],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    selectedIndex >= 0 ? selectedIndex : 0,
  );
  const [coords, setCoords] = useState<MenuCoords>({
    left: 0,
    top: 0,
    minWidth: 160,
    maxWidth: 320,
    maxHeight: 260,
    openUp: false,
  });

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth || 1024;
    const viewportH = window.innerHeight || 768;

    const minWidth = Math.min(Math.max(rect.width, 160), Math.max(160, viewportW - 16));
    const maxWidth = Math.min(360, Math.max(160, viewportW - 16));
    const estimatedHeight = Math.min(260, Math.max(44, options.length * 36 + 12));

    const spaceBelow = viewportH - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < Math.min(260, estimatedHeight) && spaceAbove > spaceBelow;
    const availableSpace = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(260, availableSpace - 12));

    const isRtl =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const menuWidthEstimate = Math.min(
      maxWidth,
      menuRef.current?.offsetWidth || minWidth,
    );
    const rawLeft = isRtl ? rect.right - menuWidthEstimate : rect.left;
    const left = Math.max(8, Math.min(viewportW - menuWidthEstimate - 8, rawLeft));

    if (openUp) {
      setCoords({
        left,
        bottom: Math.max(8, viewportH - rect.top + 6),
        minWidth,
        maxWidth,
        maxHeight,
        openUp: true,
      });
    } else {
      setCoords({
        left,
        top: Math.max(8, Math.min(viewportH - 48, rect.bottom + 6)),
        minWidth,
        maxWidth,
        maxHeight,
        openUp: false,
      });
    }
  }, [options.length]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(
    (initialIdx?: number) => {
      if (disabled || options.length === 0) return;
      const fallbackIdx =
        selectedIndex >= 0 && !options[selectedIndex]?.disabled
          ? selectedIndex
          : findNextEnabledIndex(options, -1, 1);
      setActiveIndex(initialIdx !== undefined ? initialIdx : fallbackIdx);
      setOpen(true);
    },
    [disabled, options, selectedIndex],
  );

  const commitValue = useCallback(
    (nextValue: string, optDisabled: boolean) => {
      if (disabled || optDisabled) return;
      closeMenu(true);

      if (!isControlled) {
        setUncontrolledValue(nextValue);
      }

      if (nextValue === currentValue) return;

      const nativeEl = nativeSelectRef.current;
      if (nativeEl) {
        const descriptor = Object.getOwnPropertyDescriptor(
          HTMLSelectElement.prototype,
          'value',
        );
        descriptor?.set?.call(nativeEl, nextValue);
        nativeEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    },
    [closeMenu, currentValue, disabled, isControlled],
  );

  // Allow tests or scripts dispatching direct change events on the hidden native <select>
  // to keep uncontrolled display state in sync as well.
  const handleNativeChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      if (!isControlled) {
        setUncontrolledValue(event.target.value);
      }
      onChange?.(event);
    },
    [isControlled, onChange],
  );

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const activeEl = optionRefs.current[activeIndex];
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        wrapperRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      const rect = triggerRef.current?.getBoundingClientRect();
      if (
        rect &&
        (rect.bottom < 0 || rect.top > (window.innerHeight || 768))
      ) {
        closeMenu(false);
        return;
      }
      updateMenuPosition();
    };

    const handleResize = () => updateMenuPosition();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        return;
      }
      if (event.key === 'Tab') {
        closeMenu(false);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => findNextEnabledIndex(options, prev, 1));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          findNextEnabledIndex(options, prev < 0 ? 0 : prev, -1),
        );
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        setActiveIndex(findNextEnabledIndex(options, -1, 1));
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        setActiveIndex(findNextEnabledIndex(options, 0, -1));
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const chosen = options[activeIndex];
        if (chosen && !chosen.disabled) {
          commitValue(chosen.value, chosen.disabled);
        }
        return;
      }
      if (
        event.key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const ref = typeaheadRef.current;
        if (ref.timer !== null) {
          window.clearTimeout(ref.timer);
        }
        ref.buffer = `${ref.buffer}${event.key.toLowerCase()}`;
        ref.timer = window.setTimeout(() => {
          ref.buffer = '';
          ref.timer = null;
        }, 500);
        const matchIndex = options.findIndex(
          (opt) =>
            !opt.disabled &&
            opt.label.toLowerCase().startsWith(ref.buffer),
        );
        if (matchIndex >= 0) {
          setActiveIndex(matchIndex);
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [activeIndex, closeMenu, commitValue, open, options, updateMenuPosition]);

  useEffect(() => {
    const timer = typeaheadRef.current.timer;
    return () => {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || open) return;
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      openMenu();
    }
  };

  const activeDescendantId =
    open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  const menuPortal =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-activedescendant={activeDescendantId}
            style={{
              left: coords.left,
              top: coords.top,
              bottom: coords.bottom,
              minWidth: coords.minWidth,
              maxWidth: coords.maxWidth,
              maxHeight: coords.maxHeight,
            }}
            className={cn(
              'fixed z-[80] overflow-y-auto rounded-xl border border-line bg-surface-card p-1.5 shadow-elevated ring-1 ring-brand-navy/5 dark:ring-sky-400/10',
              coords.openUp ? 'dropdown-menu-enter-up' : 'dropdown-menu-enter',
              menuClassName,
            )}
          >
            {options.map((opt, index) => {
              const isSelected = opt.value === currentValue;
              const isHighlighted = index === activeIndex;
              return (
                <button
                  key={`${opt.value}-${index}`}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  id={`${listboxId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  disabled={opt.disabled}
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIndex(index);
                  }}
                  onMouseDown={(event) => {
                    // Keep focus behavior predictable when selecting with pointer
                    event.preventDefault();
                  }}
                  onClick={() => commitValue(opt.value, opt.disabled)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-start text-xs sm:text-[13px] transition-colors select-none cursor-pointer focus-visible:outline-none',
                    opt.disabled && 'opacity-45 cursor-not-allowed',
                    !opt.disabled &&
                      isSelected &&
                      (isHighlighted
                        ? 'bg-brand-100/80 text-brand-700 font-semibold dark:bg-brand-400/20 dark:text-brand-400'
                        : 'bg-brand-50 text-brand-600 font-semibold dark:bg-brand-400/15 dark:text-brand-400'),
                    !opt.disabled &&
                      !isSelected &&
                      isHighlighted &&
                      'bg-surface-subtle text-ink-primary font-medium',
                    !opt.disabled &&
                      !isSelected &&
                      !isHighlighted &&
                      'text-ink-primary font-medium hover:bg-surface-subtle/70',
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <Check
                      size={14}
                      className="shrink-0 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      ref={wrapperRef}
      className={cn('relative inline-flex max-w-full align-middle', className)}
    >
      <select
        ref={nativeSelectRef}
        tabIndex={-1}
        aria-hidden="true"
        aria-label={ariaLabel}
        name={name}
        value={isControlled ? currentValue : uncontrolledValue}
        disabled={disabled}
        required={required}
        onChange={handleNativeChange}
        className="sr-only pointer-events-none"
        {...restSelectProps}
      >
        {children}
      </select>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-invalid={ariaInvalid}
        disabled={disabled}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'w-full min-h-[38px] inline-flex items-center justify-between gap-2 rounded-xl border bg-surface-card ps-3 pe-2.5 py-2 text-start text-xs sm:text-[13px] font-medium text-ink-primary shadow-card transition-[border-color,background-color,box-shadow,color] duration-150 cursor-pointer',
          'hover:border-brand-500/55 hover:bg-surface-subtle/40 dark:hover:border-brand-400/55 dark:hover:bg-surface-subtle/60',
          'focus-visible:outline-none focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500/20 dark:focus-visible:border-brand-400 dark:focus-visible:ring-brand-400/25',
          open
            ? 'border-brand-500 ring-2 ring-brand-500/20 dark:border-brand-400 dark:ring-brand-400/25'
            : ariaInvalid
              ? 'border-rose-500/80'
              : 'border-line',
          'disabled:opacity-55 disabled:cursor-not-allowed disabled:hover:border-line disabled:hover:bg-surface-card',
          triggerClassName,
        )}
      >
        <span className="truncate">{selectedOption?.label ?? currentValue}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-ink-muted transition-transform duration-200',
            open && 'rotate-180 text-brand-500 dark:text-brand-400',
          )}
        />
      </button>

      {menuPortal}
    </div>
  );
};
