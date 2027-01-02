/**
 * Excel-safe CSV serializer for HR reports.
 *
 * - Prefixes cells starting with formula triggers (`=`, `+`, `-`, `@`, tab, CR)
 *   with a single quote to defend against CSV/Excel formula injection.
 * - Prepends a UTF-8 BOM (`\uFEFF`) so Arabic headers and names open cleanly in
 *   Microsoft Excel without mojibake.
 */

export type CsvCellValue = string | number | boolean | null | undefined;

export function sanitizeCsvValue(value: CsvCellValue): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildExcelCsv(
  headers: readonly string[],
  rows: ReadonlyArray<readonly CsvCellValue[]>,
): string {
  const lines: string[] = [headers.map((h) => sanitizeCsvValue(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => sanitizeCsvValue(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<readonly CsvCellValue[]>,
): void {
  const csv = buildExcelCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
