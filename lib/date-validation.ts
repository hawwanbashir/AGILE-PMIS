/**
 * Parse a calendar date or ISO-8601 timestamp without JavaScript's date rollover.
 * Date-only values are interpreted at UTC midnight. Timestamps must include a timezone.
 */
export function parseStrictDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(input);
  if (!match) return null;
  const [, year, month, day] = match;
  const calendarDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (calendarDate.getUTCFullYear() !== Number(year) || calendarDate.getUTCMonth() !== Number(month) - 1 || calendarDate.getUTCDate() !== Number(day)) return null;
  const parsed = new Date(input.length === 10 ? input + "T00:00:00.000Z" : input);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
