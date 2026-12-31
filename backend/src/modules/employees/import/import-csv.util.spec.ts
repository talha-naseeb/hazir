import { BadRequestException } from '@nestjs/common';
import {
  buildCsvTemplate,
  buildErrorCsv,
  escapeCsvCellSafe,
  parseCsvContent,
} from './import-csv.util';

describe('import-csv.util', () => {
  it('parses UTF-8 BOM, quoted values, and full_name fallback cleanly', () => {
    const csv =
      '\uFEFFemployee_id,full_name,email,phone,department,job_title,role,branch_code,is_remote_allowed\r\n' +
      'EMP-1001,"Talha Naseeb",TALHA@ACME.SA,+966 50-123-4567,"Sales, Retail","Lead Associate",MANAGER,RUH-HQ,true\r\n';
    const rows = parseCsvContent(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      rowNumber: 2,
      employeeId: 'EMP-1001',
      firstName: 'Talha',
      lastName: 'Naseeb',
      email: 'talha@acme.sa',
      phone: '+966501234567',
      department: 'Sales, Retail',
      jobTitle: 'Lead Associate',
      role: 'MANAGER',
      branchCode: 'RUH-HQ',
      isRemoteAllowed: true,
    });
  });

  it('rejects CSV missing email column', () => {
    expect(() => parseCsvContent('first_name,last_name\nAli,Khan')).toThrow(BadRequestException);
  });

  it('neutralizes CSV formula injection in error exports', () => {
    expect(escapeCsvCellSafe('=CMD|calc')).toBe("'=CMD|calc");
    expect(escapeCsvCellSafe('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCellSafe('@evil')).toBe("'@evil");
    const errCsv = buildErrorCsv([
      { rowNumber: 3, email: 'bad@test.com', employeeId: '=1+1', status: 'ERROR', reason: 'Invalid' },
    ]);
    expect(errCsv).toContain("'=1+1");
  });

  it('produces a valid template that parses back with 1 sample row', () => {
    const parsed = parseCsvContent(buildCsvTemplate());
    expect(parsed).toHaveLength(1);
    expect(parsed[0].email).toBe('employee@yourcompany.com');
  });
});
