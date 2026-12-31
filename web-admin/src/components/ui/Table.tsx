import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from './cn';

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  wrapperClassName?: string;
}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, wrapperClassName, ...props }, ref) => {
    const wrapRef = useRef<HTMLDivElement | null>(null);
    // Scroll affordance: when the table is wider than its card, fade the
    // edge(s) that hide columns so horizontal scroll is discoverable
    // instead of columns looking silently cut off.
    const [edges, setEdges] = useState({ start: false, end: false });

    const updateEdges = useCallback(() => {
      const el = wrapRef.current;
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      // |scrollLeft| works for both LTR (0..max) and RTL (0..-max).
      const pos = Math.abs(el.scrollLeft);
      setEdges((prev) => {
        const next = { start: pos > 1, end: max - pos > 1 };
        return prev.start === next.start && prev.end === next.end
          ? prev
          : next;
      });
    }, []);

    useEffect(() => {
      updateEdges();
      const el = wrapRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(updateEdges);
      observer.observe(el);
      if (el.firstElementChild) observer.observe(el.firstElementChild);
      return () => observer.disconnect();
    }, [updateEdges]);

    return (
      <div className="relative w-full min-w-0">
        <div
          ref={wrapRef}
          onScroll={updateEdges}
          className={cn(
            'w-full overflow-x-auto [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-line [&::-webkit-scrollbar-track]:bg-transparent',
            wrapperClassName,
          )}
        >
          <table
            ref={ref}
            className={cn(
              'w-full caption-bottom text-start text-xs sm:text-[13px] border-collapse',
              className,
            )}
            {...props}
          />
        </div>
        {edges.start && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-0 z-10 w-8 bg-gradient-to-r from-surface-card to-transparent rtl:bg-gradient-to-l"
          />
        )}
        {edges.end && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-0 z-10 w-8 bg-gradient-to-l from-surface-card to-transparent rtl:bg-gradient-to-r"
          />
        )}
      </div>
    );
  },
);
Table.displayName = 'Table';

export const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn(
      'bg-surface-subtle/80 dark:bg-surface-subtle/60 [&_tr]:border-b [&_tr]:border-line',
      className,
    )}
    {...props}
  />
));
TableHeader.displayName = 'TableHeader';

export const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn(
      'divide-y divide-line/80 [&_tr:last-child]:border-0 text-ink-primary',
      className,
    )}
    {...props}
  />
));
TableBody.displayName = 'TableBody';

export const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      'border-t border-line bg-surface-subtle/50 font-medium [&>tr]:last:border-b-0',
      className,
    )}
    {...props}
  />
));
TableFooter.displayName = 'TableFooter';

export const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      'border-b border-line/80 transition-colors hover:bg-surface-subtle/60 data-[state=selected]:bg-brand-50/70 dark:data-[state=selected]:bg-brand-400/10',
      className,
    )}
    {...props}
  />
));
TableRow.displayName = 'TableRow';

export const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      'h-11 px-4 text-start align-middle text-[11px] font-semibold uppercase tracking-wider text-ink-muted whitespace-nowrap [&:has([role=checkbox])]:pe-0',
      className,
    )}
    {...props}
  />
));
TableHead.displayName = 'TableHead';

export const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      'px-4 py-3.5 align-middle text-ink-primary [&:has([role=checkbox])]:pe-0',
      className,
    )}
    {...props}
  />
));
TableCell.displayName = 'TableCell';

export const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn('mt-3 text-xs text-ink-muted', className)}
    {...props}
  />
));
TableCaption.displayName = 'TableCaption';
