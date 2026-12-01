/** Generated project codes: `PRJ-<year>-<number>`, the number padded to 3 digits. */
const PROJECT_CODE = /^PRJ-(\d{4})-(\d{3,})$/;

/** `PRJ-2026-001`; numbers past 999 are not padded (`PRJ-2026-1000`). */
export function formatProjectCode(year: number, n: number): string {
  return `PRJ-${year}-${String(n).padStart(3, '0')}`;
}

/** The year and number of a generated code, or null for any other code. */
export function parseProjectCode(
  code: string,
): { year: number; n: number } | null {
  const match = PROJECT_CODE.exec(code);
  return match ? { year: Number(match[1]), n: Number(match[2]) } : null;
}
