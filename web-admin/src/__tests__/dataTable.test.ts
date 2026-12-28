import React, { act } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataTable, DataTableColumnHeader } from '../components/ui/DataTable';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface SampleRow {
  id: string;
  name: string;
  department: string;
}

const SAMPLE_ROWS: SampleRow[] = [
  { id: '1', name: 'Zainab Ali', department: 'Operations' },
  { id: '2', name: 'Amina Nasser', department: 'Finance' },
  { id: '3', name: 'Omar Tariq', department: 'Engineering' },
  { id: '4', name: 'Bilal Khan', department: 'HR' },
];

const COLUMNS: ColumnDef<SampleRow>[] = [
  {
    accessorKey: 'name',
    header: ({ column }) =>
      React.createElement(DataTableColumnHeader<SampleRow, unknown>, {
        column,
        title: 'Name',
      }),
    meta: { label: 'Name' },
    cell: ({ row }) => row.original.name,
  },
  {
    accessorKey: 'department',
    header: ({ column }) =>
      React.createElement(DataTableColumnHeader<SampleRow, unknown>, {
        column,
        title: 'Department',
      }),
    meta: { label: 'Department' },
    cell: ({ row }) => row.original.department,
  },
];

describe('shadcn DataTable + Table primitives', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('renders rows cleanly and sorts ascending then descending when clicking column header', async () => {
    await act(async () => {
      root.render(
        React.createElement(DataTable<SampleRow, unknown>, {
          columns: COLUMNS,
          data: SAMPLE_ROWS,
          getRowId: (row) => row.id,
        }),
      );
    });

    const getCellNames = () =>
      Array.from(container.querySelectorAll('tbody tr td:first-child')).map((el) =>
        el.textContent?.trim(),
      );

    expect(getCellNames()).toEqual(['Zainab Ali', 'Amina Nasser', 'Omar Tariq', 'Bilal Khan']);

    const nameHeader = container.querySelector('thead th:first-child')!;
    expect(nameHeader.getAttribute('aria-sort')).toBe('none');

    const sortBtn = nameHeader.querySelector('button') as HTMLButtonElement;
    await act(async () => {
      sortBtn.click();
    });
    expect(nameHeader.getAttribute('aria-sort')).toBe('ascending');
    expect(getCellNames()).toEqual(['Amina Nasser', 'Bilal Khan', 'Omar Tariq', 'Zainab Ali']);

    await act(async () => {
      sortBtn.click();
    });
    expect(nameHeader.getAttribute('aria-sort')).toBe('descending');
    expect(getCellNames()).toEqual(['Zainab Ali', 'Omar Tariq', 'Bilal Khan', 'Amina Nasser']);
  });

  it('toggles column visibility via solid bg-surface-card menu', async () => {
    await act(async () => {
      root.render(
        React.createElement(DataTable<SampleRow, unknown>, {
          columns: COLUMNS,
          data: SAMPLE_ROWS,
          enableColumnVisibility: true,
        }),
      );
    });

    const columnsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Columns'),
    ) as HTMLButtonElement;
    expect(columnsBtn).toBeTruthy();

    await act(async () => {
      columnsBtn.click();
    });

    const menu = container.querySelector('[role="menu"]') as HTMLElement;
    expect(menu).toBeTruthy();
    expect(menu.className).toContain('bg-surface-card');
    expect(menu.className).not.toContain('/98');

    const deptCheckbox = Array.from(menu.querySelectorAll('[role="menuitemcheckbox"]')).find((el) =>
      el.textContent?.includes('Department'),
    ) as HTMLButtonElement;

    await act(async () => {
      deptCheckbox.click();
    });

    const headerTexts = Array.from(container.querySelectorAll('thead th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headerTexts).toEqual(['Name']);
  });

  it('paginates rows when pageSize is smaller than data length', async () => {
    await act(async () => {
      root.render(
        React.createElement(DataTable<SampleRow, unknown>, {
          columns: COLUMNS,
          data: SAMPLE_ROWS,
          pageSize: 2,
        }),
      );
    });

    const getCellNames = () =>
      Array.from(container.querySelectorAll('tbody tr td:first-child')).map((el) =>
        el.textContent?.trim(),
      );

    expect(getCellNames()).toEqual(['Zainab Ali', 'Amina Nasser']);
    expect(container.textContent).toContain('Showing 1–2 of 4');

    const nextBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Next'),
    ) as HTMLButtonElement;
    await act(async () => {
      nextBtn.click();
    });

    expect(getCellNames()).toEqual(['Omar Tariq', 'Bilal Khan']);
    expect(container.textContent).toContain('Page 2 of 2');
  });

  it('handles row clicks, Enter key activation, and renders emptyState when empty', async () => {
    const onRowClick = vi.fn();
    await act(async () => {
      root.render(
        React.createElement(DataTable<SampleRow, unknown>, {
          columns: COLUMNS,
          data: SAMPLE_ROWS.slice(0, 1),
          onRowClick,
        }),
      );
    });

    const row = container.querySelector('tbody tr') as HTMLTableRowElement;
    await act(async () => {
      row.click();
    });
    await act(async () => {
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onRowClick).toHaveBeenCalledTimes(2);
    expect(onRowClick).toHaveBeenCalledWith(SAMPLE_ROWS[0]);

    await act(async () => {
      root.render(
        React.createElement(DataTable<SampleRow, unknown>, {
          columns: COLUMNS,
          data: [],
          emptyState: React.createElement('div', { 'data-testid': 'custom-empty' }, 'Nothing here'),
        }),
      );
    });
    expect(container.querySelector('[data-testid="custom-empty"]')?.textContent).toBe('Nothing here');
  });
});
