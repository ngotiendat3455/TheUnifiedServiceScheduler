/**
 * Strict IANA Timezone & Date Arithmetic Utilities.
 * All timestamps stored in PostgreSQL are UTC TIMESTAMPTZ; local wall-clock
 * calculations strictly evaluate against Dealership.timezone (e.g. Asia/Ho_Chi_Minh).
 */

interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_REGEX = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

function extractPartsInTimezone(instant: Date, timeZone: string): DateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(instant);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type);
    if (!found) {
      throw new Error(`Missing Intl date part "${type}" for timezone "${timeZone}"`);
    }
    return Number.parseInt(found.value, 10);
  };

  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour'),
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

/**
 * Formats an instant into YYYY-MM-DD in the given IANA timezone.
 */
export function formatLocalDateInTimezone(instant: Date, timeZone: string): string {
  const { year, month, day } = extractPartsInTimezone(instant, timeZone);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Formats an instant into HH:MM (24-hour) in the given IANA timezone.
 */
export function formatLocalTimeHHMM(instant: Date, timeZone: string): string {
  const { hour, minute } = extractPartsInTimezone(instant, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Formats an instant into "YYYY-MM-DD HH:MM" in the given IANA timezone.
 */
export function formatLocalDateTimeDisplay(instant: Date, timeZone: string): string {
  return `${formatLocalDateInTimezone(instant, timeZone)} ${formatLocalTimeHHMM(instant, timeZone)}`;
}

/**
 * Adds a signed integer number of calendar days to a YYYY-MM-DD string.
 */
export function addDaysToDateString(dateStr: string, daysToAdd: number): string {
  const match = DATE_REGEX.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${dateStr}"`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  const utc = new Date(Date.UTC(year, month - 1, day + daysToAdd));
  return utc.toISOString().slice(0, 10);
}

/**
 * Converts a YYYY-MM-DD string to a UTC midnight Date suitable for Prisma `@db.Date` columns.
 */
export function parseDateColumnValue(dateStr: string): Date {
  const match = DATE_REGEX.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${dateStr}"`);
  }
  return new Date(`${dateStr}T00:00:00.000Z`);
}

/**
 * Formats a Prisma `@db.Date` Date object back into YYYY-MM-DD.
 */
export function formatDateColumnValue(dbDate: Date): string {
  return dbDate.toISOString().slice(0, 10);
}

/**
 * Formats a Prisma `@db.Time` Date object (1970-01-01THH:MM:SS.000Z) into HH:MM:SS.
 */
export function formatTimeColumnValue(dbTime: Date): string {
  return dbTime.toISOString().slice(11, 19);
}

/**
 * Returns ISO-8601 weekday for a YYYY-MM-DD calendar date: 1 (Monday) .. 7 (Sunday).
 */
export function getIsoWeekday(dateStr: string): number {
  const utcMidnight = parseDateColumnValue(dateStr);
  const jsDay = utcMidnight.getUTCDay(); // 0 = Sunday, 1 = Monday .. 6 = Saturday
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Converts a local calendar date (YYYY-MM-DD) + local wall-clock time (HH:MM or HH:MM:SS)
 * in a specific IANA timezone into an exact UTC Date (for PostgreSQL TIMESTAMPTZ).
 */
export function localDateTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const dateMatch = DATE_REGEX.exec(dateStr);
  const timeMatch = TIME_REGEX.exec(timeStr);
  if (!dateMatch) {
    throw new Error(`Invalid date string "${dateStr}". Expected YYYY-MM-DD.`);
  }
  if (!timeMatch) {
    throw new Error(`Invalid time string "${timeStr}". Expected HH:MM or HH:MM:SS.`);
  }

  const year = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const day = Number.parseInt(dateMatch[3], 10);
  const hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);
  const second = timeMatch[3] ? Number.parseInt(timeMatch[3], 10) : 0;

  const desiredWallMs = Date.UTC(year, month - 1, day, hour, minute, second);

  // Pass 1: estimate timezone offset at desiredWallMs
  const firstGuess = new Date(desiredWallMs);
  const firstParts = extractPartsInTimezone(firstGuess, timeZone);
  const firstObservedMs = Date.UTC(
    firstParts.year,
    firstParts.month - 1,
    firstParts.day,
    firstParts.hour,
    firstParts.minute,
    firstParts.second,
  );
  const firstCandidateMs = desiredWallMs - (firstObservedMs - desiredWallMs);

  // Pass 2: refine across potential DST transitions
  const secondParts = extractPartsInTimezone(new Date(firstCandidateMs), timeZone);
  const secondObservedMs = Date.UTC(
    secondParts.year,
    secondParts.month - 1,
    secondParts.day,
    secondParts.hour,
    secondParts.minute,
    secondParts.second,
  );
  const refinedMs = firstCandidateMs - (secondObservedMs - desiredWallMs);

  return new Date(refinedMs);
}
