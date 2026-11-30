import {
  BayDailyStatus,
  Prisma,
  PrismaClient,
  RosterAttendanceStatus,
} from '@prisma/client';
import {
  addDaysToDateString,
  formatDateColumnValue,
  formatLocalDateInTimezone,
  formatTimeColumnValue,
  getIsoWeekday,
  localDateTimeToUtc,
  parseDateColumnValue,
} from '../common/time/timezone.util';

export interface RollingRosterSyncOptions {
  /** Number of days forward to populate starting from local today (default: 60). */
  horizonDays?: number;
  /** Optional reference clock instant (defaults to current system UTC time). */
  referenceDate?: Date;
  /** Optional filter to sync a single dealership. */
  dealershipId?: string;
}

export interface RollingRosterSyncResult {
  horizonDays: number;
  dealershipsProcessed: number;
  baySchedulesInserted: number;
  technicianRostersInserted: number;
}

/**
 * Idempotent 60-day Rolling Horizon Generator for Table 1 (`bay_daily_schedules`)
 * and Table 2 (`technician_daily_rosters`).
 *
 * Uses `createMany({ skipDuplicates: true })` (`INSERT ... ON CONFLICT DO NOTHING`)
 * so re-running never throws duplicate key errors and never overwrites existing
 * operational overrides (`MAINTENANCE`, `SICK_LEAVE`, `ON_DUTY`, custom notes).
 */
export async function syncRollingHorizon(
  prisma: PrismaClient,
  options: RollingRosterSyncOptions = {},
): Promise<RollingRosterSyncResult> {
  const horizonDays = options.horizonDays ?? 60;
  const referenceDate = options.referenceDate ?? new Date();

  const dealerships = await prisma.dealership.findMany({
    where: {
      isActive: true,
      ...(options.dealershipId ? { id: options.dealershipId } : {}),
    },
    include: {
      holidays: true,
      serviceBays: {
        where: { isActive: true },
      },
      technicians: {
        where: { isActive: true },
      },
    },
  });

  const bayRowsToInsert: Prisma.BayDailyScheduleCreateManyInput[] = [];
  const techRowsToInsert: Prisma.TechnicianDailyRosterCreateManyInput[] = [];

  for (const dealership of dealerships) {
    const startLocalDate = formatLocalDateInTimezone(referenceDate, dealership.timezone);
    const defaultOpenStr = formatTimeColumnValue(dealership.defaultOpenTime);
    const defaultCloseStr = formatTimeColumnValue(dealership.defaultCloseTime);

    const holidayMap = new Map<string, string>();
    for (const holiday of dealership.holidays) {
      holidayMap.set(formatDateColumnValue(holiday.holidayDate), holiday.name);
    }

    for (let dayOffset = 0; dayOffset < horizonDays; dayOffset += 1) {
      const dateStr = addDaysToDateString(startLocalDate, dayOffset);
      const workDate = parseDateColumnValue(dateStr);
      const isoWeekday = getIsoWeekday(dateStr);
      const holidayName = holidayMap.get(dateStr);
      const isHoliday = holidayName !== undefined;

      const bayOpenUtc = localDateTimeToUtc(dateStr, defaultOpenStr, dealership.timezone);
      const bayCloseUtc = localDateTimeToUtc(dateStr, defaultCloseStr, dealership.timezone);

      for (const bay of dealership.serviceBays) {
        bayRowsToInsert.push({
          dealershipId: dealership.id,
          serviceBayId: bay.id,
          workDate,
          openTime: bayOpenUtc,
          closeTime: bayCloseUtc,
          bayStatus: isHoliday ? BayDailyStatus.CLOSED_HOLIDAY : BayDailyStatus.OPEN,
          notes: isHoliday ? `Holiday: ${holidayName}` : null,
        });
      }

      for (const tech of dealership.technicians) {
        const shiftStartStr = formatTimeColumnValue(tech.defaultShiftStart);
        const shiftEndStr = formatTimeColumnValue(tech.defaultShiftEnd);
        const shiftStartUtc = localDateTimeToUtc(dateStr, shiftStartStr, dealership.timezone);
        const shiftEndUtc = localDateTimeToUtc(dateStr, shiftEndStr, dealership.timezone);

        const worksOnThisWeekday = tech.workingDaysMask.includes(isoWeekday);

        let attendanceStatus: RosterAttendanceStatus = RosterAttendanceStatus.SCHEDULED;
        let absenceReason: string | null = null;

        if (isHoliday) {
          attendanceStatus = RosterAttendanceStatus.OFF;
          absenceReason = `Holiday: ${holidayName}`;
        } else if (!worksOnThisWeekday) {
          attendanceStatus = RosterAttendanceStatus.OFF;
          absenceReason = 'Weekly rest day';
        }

        techRowsToInsert.push({
          dealershipId: dealership.id,
          technicianId: tech.id,
          workDate,
          shiftStart: shiftStartUtc,
          shiftEnd: shiftEndUtc,
          attendanceStatus,
          absenceReason,
        });
      }
    }
  }

  const [bayResult, techResult] = await prisma.$transaction([
    prisma.bayDailySchedule.createMany({
      data: bayRowsToInsert,
      skipDuplicates: true,
    }),
    prisma.technicianDailyRoster.createMany({
      data: techRowsToInsert,
      skipDuplicates: true,
    }),
  ]);

  return {
    horizonDays,
    dealershipsProcessed: dealerships.length,
    baySchedulesInserted: bayResult.count,
    technicianRostersInserted: techResult.count,
  };
}
