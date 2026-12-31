import React, { useEffect, useRef, useState } from 'react';
import {
  Column,
  ColumnDef,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from './Button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './Table';
import { cn } from './cn';

/**
 * Design A compact density for DataTable: short rows, tighter cells.
 * Pass as `tableClassName={compactTableClassName}` (combine with a
 * min-width utility when the table needs horizontal scroll on mobile).
 */
export const compactTableClassName =
  '[&_th]:h-9 [&_th]:px-3 [&_td]:px-3 [&_td]:py-2 [&_td]:max-w-[280px]';

export interface ShiftlyColumnMeta {
  headerClassName?: string;
  cellClassName?: string;
  label?: string;
}

export interface DataTableColumnHeaderProps<TData, TValue> {
  column: Column<TData, TValue>;
  title: React.ReactNode;
  align?: 'start' | 'end';
  className?: string;
}

export function DataTableColumnHeader<TData, TValue>({
  column,
  title,
  align = 'start',
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort()) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1',
          align === 'end' && 'justify-end',
          className,
        )}
      >
        {title}
      </span>
    );
  }

  const sorted = column.getIsSorted();

  return (
    <button
      type="button"
      onClick={() => column.toggleSorting(sorted === 'asc')}
      className={cn(
        'inline-flex items-center gap-1.5 -ms-2 px-2 py-1 rounded-md text-[11px] font-semibold uppercase tracking-wider text-ink-muted hover:bg-surface-card/70 hover:text-ink-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:focus-visible:ring-brand-400',
        sorted && 'text-ink-primary',
        align === 'end' && 'ms-0 -me-2 flex-row-reverse',
        className,
      )}
    >
      <span>{title}</span>
      {sorted === 'asc' ? (
        <ArrowUp
          size={13}
          className="shrink-0 text-brand-600 dark:text-brand-400"
          aria-hidden="true"
        />
      ) : sorted === 'desc' ? (
        <ArrowDown
          size={13}
          className="shrink-0 text-brand-600 dark:text-brand-400"
          aria-hidden="true"
        />
      ) : (
        <ArrowUpDown
          size={13}
          className="shrink-0 opacity-60"
          aria-hidden="true"
        />
      )}
    </button>
  );
}

export interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  getRowId?: (row: TData, index: number) => string;
  loading?: boolean;
  loadingMessage?: React.ReactNode;
  skeletonRows?: number;
  emptyState?: React.ReactNode;
  onRowClick?: (row: TData) => void;
  rowClassName?: string | ((row: TData) => string);
  tableClassName?: string;
  containerClassName?: string;
  bordered?: boolean;
  enableColumnVisibility?: boolean;
  pageSize?: number;
  initialSorting?: SortingState;
  toolbarStart?: React.ReactNode;
  tableMeta?: Record<string, unknown>;
  isArabic?: boolean;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  getRowId,
  loading = false,
  loadingMessage,
  skeletonRows = 5,
  emptyState,
  onRowClick,
  rowClassName,
  tableClassName,
  containerClassName,
  bordered = false,
  enableColumnVisibility = false,
  pageSize,
  initialSorting = [],
  toolbarStart,
  tableMeta,
  isArabic = false,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnsOpen, setColumnsOpen] = useState(false);
  const columnsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!columnsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        columnsMenuRef.current &&
        !columnsMenuRef.current.contains(event.target as Node)
      ) {
        setColumnsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setColumnsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [columnsOpen]);

  const table = useReactTable({
    data,
    columns,
    getRowId,
    meta: tableMeta,
    state: {
      sorting,
      columnVisibility,
    },
    initialState: pageSize
      ? {
          pagination: {
            pageIndex: 0,
            pageSize,
          },
        }
      : undefined,
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(pageSize ? { getPaginationRowModel: getPaginationRowModel() } : {}),
  });

  const hideableColumns = table
    .getAllColumns()
    .filter((column) => column.getCanHide());

  const showToolbar = Boolean(
    toolbarStart || (enableColumnVisibility && hideableColumns.length > 0),
  );

  const visibleColumnsCount = Math.max(1, table.getVisibleLeafColumns().length);
  const rowModel = table.getRowModel();
  const showPagination = Boolean(pageSize && data.length > pageSize);
  const currentPageIndex = table.getState().pagination.pageIndex;
  const currentPageSize = table.getState().pagination.pageSize;
  const pageCount = Math.max(1, table.getPageCount());
  const rangeStart = data.length === 0 ? 0 : currentPageIndex * currentPageSize + 1;
  const rangeEnd = Math.min(data.length, (currentPageIndex + 1) * currentPageSize);

  return (
    <div className={cn('space-y-3', containerClassName)}>
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">{toolbarStart}</div>

          {enableColumnVisibility && hideableColumns.length > 0 && (
            <div className="relative ms-auto" ref={columnsMenuRef}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setColumnsOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={columnsOpen}
                className="gap-1.5"
              >
                <SlidersHorizontal size={13} aria-hidden="true" />
                <span>{isArabic ? 'الأعمدة' : 'Columns'}</span>
              </Button>

              {columnsOpen && (
                <div
                  role="menu"
                  aria-label={isArabic ? 'إظهار أو إخفاء الأعمدة' : 'Toggle columns'}
                  className="dropdown-menu-enter absolute end-0 mt-2 z-50 min-w-[180px] rounded-xl border border-line bg-surface-card p-1.5 shadow-elevated ring-1 ring-brand-navy/5 dark:ring-sky-400/10"
                >
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    {isArabic ? 'الأعمدة المرئية' : 'Visible columns'}
                  </p>
                  {hideableColumns.map((column) => {
                    const meta = column.columnDef.meta as
                      | ShiftlyColumnMeta
                      | undefined;
                    const label =
                      meta?.label ||
                      (typeof column.columnDef.header === 'string'
                        ? column.columnDef.header
                        : column.id);
                    const checked = column.getIsVisible();
                    return (
                      <button
                        key={column.id}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={checked}
                        onClick={() => column.toggleVisibility(!checked)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-medium text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:focus-visible:ring-brand-400"
                      >
                        <span className="truncate">{label}</span>
                        <span
                          className={cn(
                            'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
                            checked
                              ? 'border-brand-600 bg-brand-600 text-white dark:border-brand-400 dark:bg-brand-400 dark:text-[#041122]'
                              : 'border-line bg-surface-card',
                          )}
                        >
                          {checked && <Check size={11} aria-hidden="true" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div
        className={cn(
          bordered &&
            'rounded-xl border border-line bg-surface-card overflow-hidden',
          loading && data.length > 0 && 'opacity-60 transition-opacity',
        )}
      >
        <Table className={tableClassName}>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="hover:bg-transparent border-line"
              >
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta as
                    | ShiftlyColumnMeta
                    | undefined;
                  const sorted = header.column.getIsSorted();
                  const ariaSort = header.column.getCanSort()
                    ? sorted === 'asc'
                      ? 'ascending'
                      : sorted === 'desc'
                        ? 'descending'
                        : 'none'
                    : undefined;

                  return (
                    <TableHead
                      key={header.id}
                      aria-sort={ariaSort}
                      className={meta?.headerClassName}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {loading && data.length === 0 ? (
              loadingMessage ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={visibleColumnsCount}
                    className="py-12 text-center text-xs font-semibold text-ink-muted"
                  >
                    {loadingMessage}
                  </TableCell>
                </TableRow>
              ) : (
                Array.from({ length: skeletonRows }).map((_, index) => (
                  <TableRow
                    key={`skeleton-${index}`}
                    className="hover:bg-transparent motion-safe:animate-pulse"
                  >
                    <TableCell colSpan={visibleColumnsCount} className="py-4">
                      <div className="h-3 w-full rounded bg-surface-subtle" />
                    </TableCell>
                  </TableRow>
                ))
              )
            ) : rowModel.rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={visibleColumnsCount} className="p-6">
                  {emptyState ?? (
                    <p className="py-6 text-center text-xs text-ink-muted">
                      {isArabic ? 'لا توجد بيانات' : 'No records found.'}
                    </p>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              rowModel.rows.map((row) => {
                const extraRowClass =
                  typeof rowClassName === 'function'
                    ? rowClassName(row.original)
                    : rowClassName;

                return (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() ? 'selected' : undefined}
                    role={onRowClick ? 'button' : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={
                      onRowClick ? () => onRowClick(row.original) : undefined
                    }
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              onRowClick(row.original);
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      onRowClick &&
                        'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 dark:focus-visible:ring-brand-400',
                      extraRowClass,
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const meta = cell.column.columnDef.meta as
                        | ShiftlyColumnMeta
                        | undefined;
                      return (
                        <TableCell
                          key={cell.id}
                          className={meta?.cellClassName}
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {showPagination && (
        <div className="flex flex-col items-center justify-between gap-2.5 border-t border-line pt-3 text-xs text-ink-secondary sm:flex-row">
          <span className="tabular-nums">
            {isArabic
              ? `عرض ${rangeStart}–${rangeEnd} من ${data.length} • الصفحة ${currentPageIndex + 1} من ${pageCount}`
              : `Showing ${rangeStart}–${rangeEnd} of ${data.length} • Page ${currentPageIndex + 1} of ${pageCount}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
              className="gap-1"
            >
              <ChevronLeft size={14} className="rtl:rotate-180" aria-hidden="true" />
              <span>{isArabic ? 'السابق' : 'Previous'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
              className="gap-1"
            >
              <span>{isArabic ? 'التالي' : 'Next'}</span>
              <ChevronRight size={14} className="rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
