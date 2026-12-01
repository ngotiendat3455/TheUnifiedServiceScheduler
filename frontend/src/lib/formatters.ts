import { SkillCode } from '@/types/scheduler';

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} đ`;
}

export function formatLocalTime(isoTimestamp: string, timeZone = 'Asia/Ho_Chi_Minh'): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(isoTimestamp));
  } catch {
    return isoTimestamp.slice(11, 16);
  }
}

export function formatLocalDate(isoTimestamp: string, timeZone = 'Asia/Ho_Chi_Minh'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(isoTimestamp));
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

export function getTomorrowDateStr(timeZone = 'Asia/Ho_Chi_Minh'): string {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 2 * 24 * 60 * 60_000);
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(tomorrow);
  return formatted;
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function formatSkillShortLabel(skill: SkillCode): string {
  switch (skill) {
    case 'GENERAL_MAINTENANCE':
      return 'Bảo dưỡng';
    case 'BRAKE_CHASSIS':
      return 'Phanh-Gầm';
    case 'AC_ELECTRICAL':
      return 'Điều hòa';
    case 'DIAGNOSTICS':
      return 'Chẩn đoán';
    case 'EV_HIGH_VOLTAGE':
      return 'EV Cao áp';
  }
}

export function calculateTimelineCoords(
  startIso: string,
  endIso: string,
  windowStartHour = 8,
  windowEndHour = 17,
  timeZone = 'Asia/Ho_Chi_Minh',
): { leftPct: number; widthPct: number } {
  const toMinutes = (iso: string): number => {
    const hhmm = formatLocalTime(iso, timeZone);
    const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
    return h * 60 + m;
  };

  const totalSpan = (windowEndHour - windowStartHour) * 60;
  const minBoundary = windowStartHour * 60;
  const maxBoundary = windowEndHour * 60;

  const clampedStart = Math.max(minBoundary, Math.min(maxBoundary, toMinutes(startIso)));
  const clampedEnd = Math.max(clampedStart + 15, Math.min(maxBoundary, toMinutes(endIso)));

  const leftPct = ((clampedStart - minBoundary) / totalSpan) * 100;
  const widthPct = ((clampedEnd - clampedStart) / totalSpan) * 100;
  return {
    leftPct: Number(leftPct.toFixed(2)),
    widthPct: Number(widthPct.toFixed(2)),
  };
}
