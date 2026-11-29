import { describe, expect, it } from 'vitest';
import { formatProjectCode, parseProjectCode } from './project-code.js';

describe('formatProjectCode', () => {
  it('pads the number to 3 digits', () => {
    expect(formatProjectCode(2026, 1)).toBe('PRJ-2026-001');
    expect(formatProjectCode(2026, 42)).toBe('PRJ-2026-042');
  });

  it('leaves numbers past 999 unpadded', () => {
    expect(formatProjectCode(2026, 1000)).toBe('PRJ-2026-1000');
  });
});

describe('parseProjectCode', () => {
  it('reads the year and number of a generated code', () => {
    expect(parseProjectCode('PRJ-2026-007')).toEqual({ year: 2026, n: 7 });
    expect(parseProjectCode('PRJ-2026-1000')).toEqual({ year: 2026, n: 1000 });
  });

  it('returns null for codes not in the generated format', () => {
    expect(parseProjectCode('CRM-01')).toBeNull();
    expect(parseProjectCode('PRJ-26-001')).toBeNull();
    expect(parseProjectCode('prj-2026-001')).toBeNull();
  });
});
