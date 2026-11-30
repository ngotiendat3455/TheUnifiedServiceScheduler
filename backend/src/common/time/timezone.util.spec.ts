import {
  addDaysToDateString,
  formatLocalDateInTimezone,
  getIsoWeekday,
  localDateTimeToUtc,
} from './timezone.util';

describe('timezone.util', () => {
  it('converts Asia/Ho_Chi_Minh local wall-clock time to exact UTC TIMESTAMPTZ', () => {
    const startUtc = localDateTimeToUtc('2026-12-05', '09:00:00', 'Asia/Ho_Chi_Minh');
    const closeUtc = localDateTimeToUtc('2026-12-05', '17:00:00', 'Asia/Ho_Chi_Minh');

    expect(startUtc.toISOString()).toBe('2026-12-05T02:00:00.000Z');
    expect(closeUtc.toISOString()).toBe('2026-12-05T10:00:00.000Z');
  });

  it('computes ISO weekday accurately (Monday = 1, Saturday = 6, Sunday = 7)', () => {
    expect(getIsoWeekday('2026-11-30')).toBe(1); // Monday
    expect(getIsoWeekday('2026-12-05')).toBe(6); // Saturday
    expect(getIsoWeekday('2026-12-06')).toBe(7); // Sunday
  });

  it('adds calendar days across month and year boundaries cleanly', () => {
    expect(addDaysToDateString('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDaysToDateString('2026-11-30', 32)).toBe('2027-01-01');
  });

  it('formats local date in target timezone across midnight UTC boundary', () => {
    // 2026-11-30T20:00:00Z is already 2026-12-01 03:00 in Asia/Ho_Chi_Minh
    const instant = new Date('2026-11-30T20:00:00.000Z');
    expect(formatLocalDateInTimezone(instant, 'Asia/Ho_Chi_Minh')).toBe('2026-12-01');
  });
});
