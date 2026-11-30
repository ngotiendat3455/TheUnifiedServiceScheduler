import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AppointmentStatus,
  ArrivalConfirmationStatus,
  BayDailyStatus,
  Prisma,
  RosterAttendanceStatus,
  SkillCode,
  UserRole,
} from '@prisma/client';
import { AccessControlService } from '../auth/access-control.service';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { DomainException } from '../common/errors/domain.exception';
import {
  addDaysToDateString,
  formatLocalDateInTimezone,
  formatTimeColumnValue,
  localDateTimeToUtc,
  parseDateColumnValue,
} from '../common/time/timezone.util';
import { AppEnv } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { AppointmentResponseDto } from './dto/appointment.dto';
import {
  EligibleBayOptionDto,
  EligibleTechnicianOptionDto,
  ManualReassignDto,
  ReplacementOptionsResponseDto,
  RescheduleAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/appointment-lifecycle.dto';
import {
  BayScheduleWindow,
  intervalsOverlap,
  OccupiedInterval,
  selectOptimalBayAndTechnician,
  TechRosterWindow,
} from './interval-allocation.engine';

interface LockedBayScheduleRow {
  id: string;
  serviceBayId: string;
  workDate: Date;
  openTime: Date;
  closeTime: Date;
  bayStatus: string;
  bayCode: string;
  bayName: string;
  bayIsActive: boolean;
}

interface LockedTechRosterRow {
  id: string;
  technicianId: string;
  workDate: Date;
  shiftStart: Date;
  shiftEnd: Date;
  attendanceStatus: string;
  employeeCode: string;
  fullName: string;
  skillsCount: number;
  hasRequiredSkill: boolean;
  techIsActive: boolean;
}

const APPOINTMENT_DETAIL_INCLUDE = {
  dealership: {
    select: { id: true, code: true, name: true, address: true, timezone: true },
  },
  customer: {
    select: { id: true, email: true, fullName: true },
  },
  vehicle: {
    select: {
      id: true,
      vin: true,
      licensePlate: true,
      make: true,
      model: true,
      year: true,
      powertrain: true,
    },
  },
  serviceType: {
    select: {
      id: true,
      code: true,
      name: true,
      durationMinutes: true,
      requiredSkill: true,
    },
  },
  serviceBay: {
    select: { id: true, bayCode: true, name: true },
  },
  technician: {
    select: { id: true, employeeCode: true, fullName: true },
  },
} as const;

type AppointmentWithRelations = Prisma.AppointmentGetPayload<{
  include: typeof APPOINTMENT_DETAIL_INCLUDE;
}>;

const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.AWAITING_REASSIGNMENT,
  AppointmentStatus.IN_PROGRESS,
];

const ON_DUTY_ROSTER_STATUSES: RosterAttendanceStatus[] = [
  RosterAttendanceStatus.SCHEDULED,
  RosterAttendanceStatus.ON_DUTY,
];

@Injectable()
export class AppointmentLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly accessControlService: AccessControlService,
  ) {}

  async getReplacementOptions(
    currentUser: JwtPayload,
    appointmentId: string,
  ): Promise<ReplacementOptionsResponseDto> {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        dealership: true,
        serviceType: true,
      },
    });

    if (!appointment) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, appointment.dealershipId);

    const tz = appointment.dealership.timezone;
    const workDateStr = formatLocalDateInTimezone(appointment.startTime, tz);
    const workDate = parseDateColumnValue(workDateStr);
    const dayStartUtc = localDateTimeToUtc(workDateStr, '00:00:00', tz);
    const dayEndUtc = localDateTimeToUtc(addDaysToDateString(workDateStr, 1), '00:00:00', tz);
    const startMs = appointment.startTime.getTime();
    const endMs = appointment.endTime.getTime();
    const requiredSkill = appointment.serviceType.requiredSkill;

    const [openBays, onDutyQualifiedTechs, otherAppointments, activeBlocks] = await Promise.all([
      this.prisma.bayDailySchedule.findMany({
        where: {
          dealershipId: appointment.dealershipId,
          workDate,
          bayStatus: BayDailyStatus.OPEN,
          serviceBay: { isActive: true },
        },
        include: { serviceBay: true },
      }),
      this.prisma.technicianDailyRoster.findMany({
        where: {
          dealershipId: appointment.dealershipId,
          workDate,
          attendanceStatus: { in: ON_DUTY_ROSTER_STATUSES },
          technician: {
            isActive: true,
            skills: { has: requiredSkill },
          },
        },
        include: { technician: true },
      }),
      this.prisma.appointment.findMany({
        where: {
          dealershipId: appointment.dealershipId,
          id: { not: appointment.id },
          status: { in: ACTIVE_APPOINTMENT_STATUSES },
          startTime: { lt: dayEndUtc },
          endTime: { gt: dayStartUtc },
        },
        select: {
          serviceBayId: true,
          technicianId: true,
          startTime: true,
          endTime: true,
        },
      }),
      this.prisma.resourceBlock.findMany({
        where: {
          dealershipId: appointment.dealershipId,
          isActive: true,
          startTime: { lt: dayEndUtc },
          endTime: { gt: dayStartUtc },
        },
        select: {
          serviceBayId: true,
          technicianId: true,
          startTime: true,
          endTime: true,
        },
      }),
    ]);

    const eligibleBays: EligibleBayOptionDto[] = openBays
      .filter((row) => {
        if (row.openTime.getTime() > startMs || row.closeTime.getTime() < endMs) {
          return false;
        }
        const bayBusy = otherAppointments.some(
          (a) =>
            a.serviceBayId === row.serviceBayId &&
            intervalsOverlap(startMs, endMs, a.startTime.getTime(), a.endTime.getTime()),
        );
        const bayBlocked = activeBlocks.some(
          (b) =>
            b.serviceBayId === row.serviceBayId &&
            intervalsOverlap(startMs, endMs, b.startTime.getTime(), b.endTime.getTime()),
        );
        return !bayBusy && !bayBlocked;
      })
      .map((row) => {
        const bookedMs = otherAppointments
          .filter((a) => a.serviceBayId === row.serviceBayId)
          .reduce((acc, a) => acc + (a.endTime.getTime() - a.startTime.getTime()), 0);
        return {
          id: row.serviceBayId,
          bayCode: row.serviceBay.bayCode,
          name: row.serviceBay.name,
          bookedMinutesOnDate: Math.round(bookedMs / 60_000),
        };
      })
      .sort((a, b) => a.bookedMinutesOnDate - b.bookedMinutesOnDate || a.bayCode.localeCompare(b.bayCode));

    const eligibleTechnicians: EligibleTechnicianOptionDto[] = onDutyQualifiedTechs
      .filter((row) => {
        if (row.shiftStart.getTime() > startMs || row.shiftEnd.getTime() < endMs) {
          return false;
        }
        const techBusy = otherAppointments.some(
          (a) =>
            a.technicianId === row.technicianId &&
            intervalsOverlap(startMs, endMs, a.startTime.getTime(), a.endTime.getTime()),
        );
        const techBlocked = activeBlocks.some(
          (b) =>
            b.technicianId === row.technicianId &&
            intervalsOverlap(startMs, endMs, b.startTime.getTime(), b.endTime.getTime()),
        );
        return !techBusy && !techBlocked;
      })
      .map((row) => {
        const bookedMs = otherAppointments
          .filter((a) => a.technicianId === row.technicianId)
          .reduce((acc, a) => acc + (a.endTime.getTime() - a.startTime.getTime()), 0);
        return {
          id: row.technicianId,
          employeeCode: row.technician.employeeCode,
          fullName: row.technician.fullName,
          skills: row.technician.skills,
          bookedMinutesOnDate: Math.round(bookedMs / 60_000),
        };
      })
      .sort((a, b) => {
        const skillDiff = a.skills.length - b.skills.length;
        if (skillDiff !== 0) return skillDiff;
        const loadDiff = a.bookedMinutesOnDate - b.bookedMinutesOnDate;
        if (loadDiff !== 0) return loadDiff;
        return a.id.localeCompare(b.id);
      });

    return {
      appointmentId: appointment.id,
      status: appointment.status,
      reassignmentReason: appointment.reassignmentReason,
      requiredSkill,
      startTime: appointment.startTime.toISOString(),
      endTime: appointment.endTime.toISOString(),
      currentBayStillValid: eligibleBays.some((b) => b.id === appointment.serviceBayId),
      currentTechnicianStillValid: eligibleTechnicians.some(
        (t) => t.id === appointment.technicianId,
      ),
      eligibleTechnicians,
      eligibleBays,
    };
  }

  async manualReassign(
    currentUser: JwtPayload,
    appointmentId: string,
    dto: ManualReassignDto,
  ): Promise<AppointmentResponseDto> {
    if (!dto.technicianId && !dto.serviceBayId) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one of technicianId or serviceBayId must be provided.',
      );
    }

    const existing = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        dealership: true,
        serviceType: true,
      },
    });

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    const targetBayId = dto.serviceBayId ?? existing.serviceBayId;
    const targetTechId = dto.technicianId ?? existing.technicianId;
    const tz = existing.dealership.timezone;
    const workDateStr = formatLocalDateInTimezone(existing.startTime, tz);
    const dayStartUtc = localDateTimeToUtc(workDateStr, '00:00:00', tz);
    const dayEndUtc = localDateTimeToUtc(addDaysToDateString(workDateStr, 1), '00:00:00', tz);
    const startMs = existing.startTime.getTime();
    const endMs = existing.endTime.getTime();
    const requiredSkill: SkillCode = existing.serviceType.requiredSkill;

    // Pre-check Technician existence, dealership isolation, and Skill Qualification (Invariant #4)
    const targetTech = await this.prisma.technician.findUnique({
      where: { id: targetTechId },
      select: { id: true, dealershipId: true, skills: true, isActive: true, fullName: true },
    });
    if (!targetTech) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Technician "${targetTechId}" was not found.`,
      );
    }
    if (targetTech.dealershipId !== existing.dealershipId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_DEALERSHIP_SCOPE',
        'Cannot assign a technician belonging to another dealership.',
      );
    }
    if (!targetTech.skills.includes(requiredSkill)) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'SKILL_MISMATCH',
        `Technician "${targetTech.fullName}" lacks required skill "${requiredSkill}".`,
      );
    }

    const targetBay = await this.prisma.serviceBay.findUnique({
      where: { id: targetBayId },
      select: { id: true, dealershipId: true, isActive: true, name: true },
    });
    if (!targetBay) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `ServiceBay "${targetBayId}" was not found.`,
      );
    }
    if (targetBay.dealershipId !== existing.dealershipId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_DEALERSHIP_SCOPE',
        'Cannot assign a service bay belonging to another dealership.',
      );
    }

    const updated = await this.prisma.$transaction(
      async (tx) => {
        // Strict Lock DAG: 1) bay_daily_schedules (id ASC) -> 2) technician_daily_rosters (id ASC) -> 3) appointments
        const lockedBays = await tx.$queryRaw<LockedBayScheduleRow[]>`
          SELECT
            bds.id,
            bds.service_bay_id AS "serviceBayId",
            bds.work_date AS "workDate",
            bds.open_time AS "openTime",
            bds.close_time AS "closeTime",
            bds.bay_status::text AS "bayStatus",
            sb.bay_code AS "bayCode",
            sb.name AS "bayName",
            sb.is_active AS "bayIsActive"
          FROM bay_daily_schedules bds
          INNER JOIN service_bays sb ON sb.id = bds.service_bay_id
          WHERE bds.dealership_id = ${existing.dealershipId}::uuid
            AND bds.work_date = ${workDateStr}::date
          ORDER BY bds.id ASC
          FOR UPDATE OF bds
        `;

        const lockedTechs = await tx.$queryRaw<LockedTechRosterRow[]>`
          SELECT
            tdr.id,
            tdr.technician_id AS "technicianId",
            tdr.work_date AS "workDate",
            tdr.shift_start AS "shiftStart",
            tdr.shift_end AS "shiftEnd",
            tdr.attendance_status::text AS "attendanceStatus",
            t.employee_code AS "employeeCode",
            t.full_name AS "fullName",
            cardinality(t.skills)::int AS "skillsCount",
            (${requiredSkill}::skill_code = ANY(t.skills)) AS "hasRequiredSkill",
            t.is_active AS "techIsActive"
          FROM technician_daily_rosters tdr
          INNER JOIN technicians t ON t.id = tdr.technician_id
          WHERE tdr.dealership_id = ${existing.dealershipId}::uuid
            AND tdr.work_date = ${workDateStr}::date
          ORDER BY tdr.id ASC
          FOR UPDATE OF tdr
        `;

        const lockedAppt = await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status::text AS status
          FROM appointments
          WHERE id = ${appointmentId}::uuid
          FOR UPDATE
        `;
        const currentStatus = lockedAppt[0]?.status;
        if (
          currentStatus !== AppointmentStatus.CONFIRMED &&
          currentStatus !== AppointmentStatus.AWAITING_REASSIGNMENT
        ) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INVALID_STATUS_TRANSITION',
            `Cannot reassign an appointment in status "${String(currentStatus)}".`,
          );
        }

        // 3-Pillar Re-Confirmation Gate inside lock:
        const bayRow = lockedBays.find((b) => b.serviceBayId === targetBayId);
        if (
          !bayRow ||
          !bayRow.bayIsActive ||
          bayRow.bayStatus !== 'OPEN' ||
          bayRow.openTime.getTime() > startMs ||
          bayRow.closeTime.getTime() < endMs
        ) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'RESOURCE_UNAVAILABLE',
            `ServiceBay "${targetBay.name}" is closed or outside operating hours.`,
          );
        }

        const techRow = lockedTechs.find((t) => t.technicianId === targetTechId);
        if (!techRow || !techRow.hasRequiredSkill) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'SKILL_MISMATCH',
            `Selected technician lacks required skill "${requiredSkill}".`,
          );
        }
        if (
          !techRow.techIsActive ||
          (techRow.attendanceStatus !== 'SCHEDULED' &&
            techRow.attendanceStatus !== 'ON_DUTY') ||
          techRow.shiftStart.getTime() > startMs ||
          techRow.shiftEnd.getTime() < endMs
        ) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'RESOURCE_UNAVAILABLE',
            `Technician "${targetTech.fullName}" is not on duty during the appointment window.`,
          );
        }

        const [otherAppointments, activeBlocks] = await Promise.all([
          tx.appointment.findMany({
            where: {
              dealershipId: existing.dealershipId,
              id: { not: appointmentId },
              status: { in: ACTIVE_APPOINTMENT_STATUSES },
              startTime: { lt: dayEndUtc },
              endTime: { gt: dayStartUtc },
            },
            select: { serviceBayId: true, technicianId: true, startTime: true, endTime: true },
          }),
          tx.resourceBlock.findMany({
            where: {
              dealershipId: existing.dealershipId,
              isActive: true,
              startTime: { lt: dayEndUtc },
              endTime: { gt: dayStartUtc },
            },
            select: { serviceBayId: true, technicianId: true, startTime: true, endTime: true },
          }),
        ]);

        const combinedOccupied = [...otherAppointments, ...activeBlocks];
        const bayConflict = combinedOccupied.some(
          (item) =>
            item.serviceBayId === targetBayId &&
            intervalsOverlap(startMs, endMs, item.startTime.getTime(), item.endTime.getTime()),
        );
        if (bayConflict) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'RESOURCE_UNAVAILABLE',
            `ServiceBay "${targetBay.name}" has an overlapping appointment or maintenance block.`,
          );
        }

        const techConflict = combinedOccupied.some(
          (item) =>
            item.technicianId === targetTechId &&
            intervalsOverlap(startMs, endMs, item.startTime.getTime(), item.endTime.getTime()),
        );
        if (techConflict) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'RESOURCE_UNAVAILABLE',
            `Technician "${targetTech.fullName}" has an overlapping appointment or block.`,
          );
        }

        return tx.appointment.update({
          where: { id: appointmentId },
          data: {
            serviceBayId: targetBayId,
            technicianId: targetTechId,
            status: AppointmentStatus.CONFIRMED,
            reassignmentReason: null,
          },
          include: APPOINTMENT_DETAIL_INCLUDE,
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 10_000,
        timeout: 15_000,
      },
    );

    return this.toResponseDto(updated);
  }

  async rescheduleAppointment(
    currentUser: JwtPayload,
    appointmentId: string,
    dto: RescheduleAppointmentDto,
    referenceNow: Date = new Date(),
  ): Promise<AppointmentResponseDto> {
    const existing = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        dealership: true,
        serviceType: true,
      },
    });

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    if (currentUser.role === UserRole.CUSTOMER) {
      this.accessControlService.assertCustomerOwnershipOrStaff(currentUser, existing.customerId);
    } else {
      this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);
    }

    const newStartTime = new Date(dto.newStartTime);
    if (Number.isNaN(newStartTime.getTime())) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TIME_WINDOW',
        'newStartTime must be a valid ISO-8601 timestamp.',
      );
    }

    const dealership = existing.dealership;
    const serviceType = existing.serviceType;
    const newEndTime = new Date(newStartTime.getTime() + serviceType.durationMinutes * 60_000);
    const newWorkDateStr = formatLocalDateInTimezone(newStartTime, dealership.timezone);
    const oldWorkDateStr = formatLocalDateInTimezone(existing.startTime, dealership.timezone);

    const todayLocal = formatLocalDateInTimezone(referenceNow, dealership.timezone);
    const maxHorizonDays = this.configService.get('MAX_BOOKING_HORIZON_DAYS', { infer: true });
    const minAdvanceMinutes = this.configService.get('MIN_CUSTOMER_ADVANCE_MINUTES', {
      infer: true,
    });
    const maxDateLocal = addDaysToDateString(todayLocal, maxHorizonDays);

    const minAllowedStartMs =
      currentUser.role === UserRole.CUSTOMER
        ? referenceNow.getTime() + minAdvanceMinutes * 60_000
        : referenceNow.getTime() - 60_000;

    if (
      newStartTime.getTime() < minAllowedStartMs ||
      newWorkDateStr < todayLocal ||
      newWorkDateStr > maxDateLocal
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'OUTSIDE_BOOKING_HORIZON',
        'Requested reschedule start time falls outside the allowed booking horizon.',
      );
    }

    const defaultOpenUtc = localDateTimeToUtc(
      newWorkDateStr,
      formatTimeColumnValue(dealership.defaultOpenTime),
      dealership.timezone,
    );
    const defaultCloseUtc = localDateTimeToUtc(
      newWorkDateStr,
      formatTimeColumnValue(dealership.defaultCloseTime),
      dealership.timezone,
    );

    if (
      newStartTime.getTime() < defaultOpenUtc.getTime() ||
      newEndTime.getTime() > defaultCloseUtc.getTime()
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'OUTSIDE_OPERATING_HOURS',
        'Requested reschedule window exceeds dealership operating hours.',
      );
    }

    const dayStartUtc = localDateTimeToUtc(newWorkDateStr, '00:00:00', dealership.timezone);
    const dayEndUtc = localDateTimeToUtc(
      addDaysToDateString(newWorkDateStr, 1),
      '00:00:00',
      dealership.timezone,
    );

    const updated = await this.prisma.$transaction(
      async (tx) => {
        // Lock both old and new work dates in strict global `id ASC` order to prevent deadlocks
        const lockedBayRows = await tx.$queryRaw<LockedBayScheduleRow[]>`
          SELECT
            bds.id,
            bds.service_bay_id AS "serviceBayId",
            bds.work_date AS "workDate",
            bds.open_time AS "openTime",
            bds.close_time AS "closeTime",
            bds.bay_status::text AS "bayStatus",
            sb.bay_code AS "bayCode",
            sb.name AS "bayName",
            sb.is_active AS "bayIsActive"
          FROM bay_daily_schedules bds
          INNER JOIN service_bays sb ON sb.id = bds.service_bay_id
          WHERE bds.dealership_id = ${dealership.id}::uuid
            AND bds.work_date IN (${oldWorkDateStr}::date, ${newWorkDateStr}::date)
          ORDER BY bds.id ASC
          FOR UPDATE OF bds
        `;

        const lockedTechRows = await tx.$queryRaw<LockedTechRosterRow[]>`
          SELECT
            tdr.id,
            tdr.technician_id AS "technicianId",
            tdr.work_date AS "workDate",
            tdr.shift_start AS "shiftStart",
            tdr.shift_end AS "shiftEnd",
            tdr.attendance_status::text AS "attendanceStatus",
            t.employee_code AS "employeeCode",
            t.full_name AS "fullName",
            cardinality(t.skills)::int AS "skillsCount",
            (${serviceType.requiredSkill}::skill_code = ANY(t.skills)) AS "hasRequiredSkill",
            t.is_active AS "techIsActive"
          FROM technician_daily_rosters tdr
          INNER JOIN technicians t ON t.id = tdr.technician_id
          WHERE tdr.dealership_id = ${dealership.id}::uuid
            AND tdr.work_date IN (${oldWorkDateStr}::date, ${newWorkDateStr}::date)
          ORDER BY tdr.id ASC
          FOR UPDATE OF tdr
        `;

        const lockedAppt = await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status::text AS status
          FROM appointments
          WHERE id = ${appointmentId}::uuid
          FOR UPDATE
        `;
        const currentStatus = lockedAppt[0]?.status;
        if (
          currentStatus !== AppointmentStatus.CONFIRMED &&
          currentStatus !== AppointmentStatus.AWAITING_REASSIGNMENT
        ) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'INVALID_STATUS_TRANSITION',
            `Cannot reschedule an appointment in status "${String(currentStatus)}".`,
          );
        }

        const newDateIsoPrefix = newWorkDateStr;
        const targetDayBays = lockedBayRows.filter(
          (r) => r.workDate.toISOString().slice(0, 10) === newDateIsoPrefix,
        );
        const targetDayTechs = lockedTechRows.filter(
          (r) => r.workDate.toISOString().slice(0, 10) === newDateIsoPrefix,
        );

        if (
          targetDayBays.length === 0 ||
          targetDayBays.every((r) => r.bayStatus === 'CLOSED_HOLIDAY')
        ) {
          throw new DomainException(
            HttpStatus.BAD_REQUEST,
            'OUTSIDE_OPERATING_HOURS',
            `Dealership "${dealership.code}" is closed on ${newWorkDateStr}.`,
          );
        }

        const [otherAppointments, activeBlocks] = await Promise.all([
          tx.appointment.findMany({
            where: {
              dealershipId: dealership.id,
              id: { not: appointmentId },
              status: { in: ACTIVE_APPOINTMENT_STATUSES },
              startTime: { lt: dayEndUtc },
              endTime: { gt: dayStartUtc },
            },
            select: { serviceBayId: true, technicianId: true, startTime: true, endTime: true },
          }),
          tx.resourceBlock.findMany({
            where: {
              dealershipId: dealership.id,
              isActive: true,
              startTime: { lt: dayEndUtc },
              endTime: { gt: dayStartUtc },
            },
            select: { serviceBayId: true, technicianId: true, startTime: true, endTime: true },
          }),
        ]);

        const openBays: BayScheduleWindow[] = targetDayBays
          .filter((r) => r.bayStatus === 'OPEN' && r.bayIsActive)
          .map((r) => ({
            serviceBayId: r.serviceBayId,
            bayCode: r.bayCode,
            bayName: r.bayName,
            openTimeMs: r.openTime.getTime(),
            closeTimeMs: r.closeTime.getTime(),
          }));

        const qualifiedTechs: TechRosterWindow[] = targetDayTechs
          .filter(
            (r) =>
              (r.attendanceStatus === 'SCHEDULED' || r.attendanceStatus === 'ON_DUTY') &&
              r.techIsActive &&
              r.hasRequiredSkill,
          )
          .map((r) => ({
            technicianId: r.technicianId,
            employeeCode: r.employeeCode,
            fullName: r.fullName,
            skillsCount: Number(r.skillsCount),
            shiftStartMs: r.shiftStart.getTime(),
            shiftEndMs: r.shiftEnd.getTime(),
          }));

        const activeApptIntervals: OccupiedInterval[] = otherAppointments.map((a) => ({
          serviceBayId: a.serviceBayId,
          technicianId: a.technicianId,
          startTimeMs: a.startTime.getTime(),
          endTimeMs: a.endTime.getTime(),
        }));
        const activeBlockIntervals: OccupiedInterval[] = activeBlocks.map((b) => ({
          serviceBayId: b.serviceBayId,
          technicianId: b.technicianId,
          startTimeMs: b.startTime.getTime(),
          endTimeMs: b.endTime.getTime(),
        }));

        const allocation = selectOptimalBayAndTechnician({
          startTimeMs: newStartTime.getTime(),
          endTimeMs: newEndTime.getTime(),
          openBays,
          qualifiedTechs,
          activeAppointments: activeApptIntervals,
          activeBlocks: activeBlockIntervals,
        });

        if (!allocation.ok) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            allocation.failureCode,
            `Unable to reschedule: ${allocation.failureCode}.`,
          );
        }

        return tx.appointment.update({
          where: { id: appointmentId },
          data: {
            startTime: newStartTime,
            endTime: newEndTime,
            serviceBayId: allocation.selectedBay.serviceBayId,
            technicianId: allocation.selectedTechnician.technicianId,
            status: AppointmentStatus.CONFIRMED,
            reassignmentReason: null,
            arrivalConfirmationStatus: ArrivalConfirmationStatus.UNVERIFIED,
            verifiedAt: null,
          },
          include: APPOINTMENT_DETAIL_INCLUDE,
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 10_000,
        timeout: 15_000,
      },
    );

    return this.toResponseDto(updated);
  }

  async verifyPreArrival(
    currentUser: JwtPayload,
    appointmentId: string,
  ): Promise<AppointmentResponseDto> {
    const existing = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, dealershipId: true, status: true },
    });

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    if (existing.status === AppointmentStatus.AWAITING_REASSIGNMENT) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'APPOINTMENT_AWAITING_REASSIGNMENT',
        'Cannot verify customer arrival while appointment is awaiting resource reassignment.',
      );
    }

    if (existing.status !== AppointmentStatus.CONFIRMED) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_STATUS_TRANSITION',
        `Arrival confirmation is only permitted for CONFIRMED appointments (current: "${existing.status}").`,
      );
    }

    const updated = await this.prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        arrivalConfirmationStatus: ArrivalConfirmationStatus.VERIFIED,
        verifiedAt: new Date(),
      },
      include: APPOINTMENT_DETAIL_INCLUDE,
    });

    return this.toResponseDto(updated);
  }

  async transitionWorkshopStatus(
    currentUser: JwtPayload,
    appointmentId: string,
    dto: UpdateAppointmentStatusDto,
  ): Promise<AppointmentResponseDto> {
    const existing = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: { id: true, dealershipId: true, status: true },
    });

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status::text AS status
        FROM appointments
        WHERE id = ${appointmentId}::uuid
        FOR UPDATE
      `;
      const currentStatus = locked[0]?.status;

      if (currentStatus === AppointmentStatus.AWAITING_REASSIGNMENT) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'APPOINTMENT_AWAITING_REASSIGNMENT',
          'Cannot check vehicle into bay while appointment is in AWAITING_REASSIGNMENT.',
        );
      }

      const isValidConfirmedToInProgress =
        currentStatus === AppointmentStatus.CONFIRMED &&
        dto.status === AppointmentStatus.IN_PROGRESS;
      const isValidInProgressToCompleted =
        currentStatus === AppointmentStatus.IN_PROGRESS &&
        dto.status === AppointmentStatus.COMPLETED;

      if (!isValidConfirmedToInProgress && !isValidInProgressToCompleted) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'INVALID_STATUS_TRANSITION',
          `Invalid transition from "${String(currentStatus)}" to "${dto.status}".`,
        );
      }

      return tx.appointment.update({
        where: { id: appointmentId },
        data: { status: dto.status },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });
    });

    return this.toResponseDto(updated);
  }

  private toResponseDto(record: AppointmentWithRelations): AppointmentResponseDto {
    return {
      id: record.id,
      bookingReference: record.bookingReference,
      status: record.status,
      arrivalConfirmationStatus: record.arrivalConfirmationStatus,
      bookingChannel: record.bookingChannel,
      startTime: record.startTime.toISOString(),
      endTime: record.endTime.toISOString(),
      reassignmentReason: record.reassignmentReason,
      customerNotes: record.customerNotes,
      cancelledReason: record.cancelledReason,
      cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
      verifiedAt: record.verifiedAt ? record.verifiedAt.toISOString() : null,
      customerId: record.customerId,
      dealership: record.dealership,
      vehicle: record.vehicle,
      serviceType: record.serviceType,
      serviceBay: record.serviceBay,
      technician: record.technician,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
