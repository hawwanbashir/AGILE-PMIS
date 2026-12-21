export function isValidFiscalYearFilter(value: string | null): boolean {
  if (value === null) return true;
  if (!/^\\d{4}$/.test(value)) return false;
  const year = Number(value);
  return Number.isInteger(year) && year >= 2000 && year <= 2200;
}

export function parseObservationDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}
