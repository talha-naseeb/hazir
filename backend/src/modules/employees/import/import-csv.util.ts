import { BadRequestException } from '@nestjs/common';

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CSV_ROWS = 1000;

export const CSV_TEMPLATE_HEADERS = [
  'employee_id',
  'first_name',
  'last_name',
  'email',
  'phone',
  'department',
  'job_title',
  'role',
  'branch_code',
  'manager_employee_id',
  'is_remote_allowed',
] as const;

export interface ParsedCsvEmployeeRow {
  rowNumber: number; // 1-indexed data row (header is row 1, first employee is row 2)
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  department: string;
  jobTitle: string;
  role: string;
  branchCode: string;
  managerEmployeeId: string;
  isRemoteAllowed: boolean;
}

export function buildCsvTemplate(): string {
  const header = CSV_TEMPLATE_HEADERS.join(',');
  const example = [
    'EMP-1001',
    'Ahmed',
    'Al-Mansoor',
    'employee@yourcompany.com',
    '+966501234567',
    'Operations',
    'Field Supervisor',
    'EMPLOYEE',
    'RUH-HQ',
    '',
    'false',
  ].join(',');
  return `${header}\n${example}\n`;
}

/**
 * Neutralizes spreadsheet formula injection (CSV cells starting with =, +, -, @,
 * tab, or CR) and quotes cells containing commas, quotes, or newlines.
 */
export function escapeCsvCellSafe(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildErrorCsv(
  rows: Array<{
    rowNumber: number;
    email: string;
    employeeId: string;
    status: string;
    reason?: string | null;
  }>,
): string {
  const header = ['row_number', 'email', 'employee_id', 'status', 'reason'].join(',');
  const lines = rows.map((r) =>
    [
      escapeCsvCellSafe(r.rowNumber),
      escapeCsvCellSafe(r.email),
      escapeCsvCellSafe(r.employeeId),
      escapeCsvCellSafe(r.status),
      escapeCsvCellSafe(r.reason ?? ''),
    ].join(','),
  );
  return [header, ...lines].join('\n');
}

function splitCsvLines(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function parseBool(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes' || v === 'y';
}

export function parseCsvContent(rawCsv: string): ParsedCsvEmployeeRow[] {
  if (!rawCsv || typeof rawCsv !== 'string') {
    throw new BadRequestException('CSV content is required.');
  }
  const byteLength = Buffer.byteLength(rawCsv, 'utf8');
  if (byteLength > MAX_CSV_BYTES) {
    throw new BadRequestException('CSV file exceeds the 2 MB maximum size limit.');
  }

  // Strip Excel UTF-8 BOM if present
  const cleaned = rawCsv.replace(/^\uFEFF/, '');
  const matrix = splitCsvLines(cleaned);
  if (matrix.length < 2) {
    throw new BadRequestException('CSV must contain a header row and at least one employee row.');
  }

  const headers = matrix[0].map(normalizeHeader);
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    throw new BadRequestException(
      `CSV contains ${dataRows.length} rows, exceeding the maximum of ${MAX_CSV_ROWS} rows per upload.`,
    );
  }

  const col = (names: string[]) => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxEmployeeId = col(['employee_id', 'emp_id', 'id']);
  const idxFirstName = col(['first_name', 'firstname']);
  const idxLastName = col(['last_name', 'lastname']);
  const idxFullName = col(['full_name', 'fullname', 'name']);
  const idxEmail = col(['email', 'work_email', 'email_address']);
  const idxPhone = col(['phone', 'mobile', 'phone_number']);
  const idxDepartment = col(['department', 'dept']);
  const idxJobTitle = col(['job_title', 'title', 'position']);
  const idxRole = col(['role']);
  const idxBranchCode = col(['branch_code', 'branch']);
  const idxManagerEmpId = col(['manager_employee_id', 'manager_id', 'reports_to']);
  const idxRemote = col(['is_remote_allowed', 'remote', 'remote_allowed']);

  if (idxEmail === -1) {
    throw new BadRequestException('CSV is missing required column: email');
  }

  return dataRows.map((cells, index) => {
    const read = (i: number) => (i >= 0 && i < cells.length ? cells[i].trim() : '');
    let firstName = read(idxFirstName);
    let lastName = read(idxLastName);
    const fullName = read(idxFullName);
    if ((!firstName || !lastName) && fullName) {
      const parts = fullName.split(/\s+/).filter(Boolean);
      if (!firstName) firstName = parts[0] ?? '';
      if (!lastName) lastName = parts.slice(1).join(' ');
    }

    return {
      rowNumber: index + 2,
      employeeId: read(idxEmployeeId),
      firstName,
      lastName,
      email: read(idxEmail).toLowerCase(),
      phone: read(idxPhone).replace(/[\s()-]+/g, ''),
      department: read(idxDepartment),
      jobTitle: read(idxJobTitle),
      role: read(idxRole).toUpperCase() || 'EMPLOYEE',
      branchCode: read(idxBranchCode),
      managerEmployeeId: read(idxManagerEmpId),
      isRemoteAllowed: parseBool(read(idxRemote)),
    };
  });
}
