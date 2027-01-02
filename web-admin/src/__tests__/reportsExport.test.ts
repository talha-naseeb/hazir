import { describe, expect, it } from 'vitest';
import { buildExcelCsv, sanitizeCsvValue } from '../utils/csvExport';

describe('csvExport', () => {
  it('neutralizes Excel formula-injection characters', () => {
    expect(sanitizeCsvValue('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeCsvValue('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitizeCsvValue('-100')).toBe("'-100");
    expect(sanitizeCsvValue('@import')).toBe("'@import");
  });

  it('quotes cells containing commas or quotes and prepends UTF-8 BOM for Arabic Excel support', () => {
    const csv = buildExcelCsv(
      ['Employee', 'Department'],
      [['سارة العتيبي', 'Operations, "Riyadh"']],
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe('\uFEFFEmployee,Department\r\nسارة العتيبي,"Operations, ""Riyadh"""');
  });
});
