import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AppointmentStatus,
  ArrivalConfirmationStatus,
  BayDailyStatus,
  Prisma,
  RosterAttendanceStatus,
} from '@prisma/client';
import { AccessControlService } from '../auth/access-control.service';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { DomainException } from '../common/errors/domain.exception';
import {
  addDaysToDateString,
  formatDateColumnValue,
  formatLocalDateInTimezone,
  formatTimeColumnValue,
  localDateTimeToUtc,
  parseDateColumnValue,
} from '../common/time/timezone.util';
import { PrismaService } from '../database/prisma.service';
import { AppointmentResponseDto } from '../scheduling/dto/appointment.dto';
import {
  CreateDealershipHolidayDto,
  CreateResourceBlockDto,
  CreateResourceBlockResponseDto,
  DailyDashboardQueryDto,
  DailyDashboardResponseDto,
  ResourceBlockItemDto,
  UpdateBayScheduleDto,
  UpdateTechnicianActiveDto,
  UpdateTechnicianRosterDto,
} from './dto/operations.dto';

const APPOINTMENT_DETAIL_INCLUDE = {
  dealership: {
    select: { id: true, code: true, name: true, address: true, timezone: true },
  },
  customer: {
    select: { id: true, email: true, fullName: true, phone: true },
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

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControlService: AccessControlService,
  ) {}

  async getDailyDashboard(
    currentUser: JwtPayload,
    query: DailyDashboardQueryDto,
  ): Promise<DailyDashboardResponseDto> {
    const dealershipId = this.requireStaffDealershipId(currentUser);
    const dealership = await this.prisma.dealership.findUniqueOrThrow({
      where: { id: dealershipId },
    });

    const now = new Date();
    const todayLocal = formatLocalDateInTimezone(now, dealership.timezone);
    const effectiveDate = query.date ?? todayLocal;
    const workDate = parseDateColumnValue(effectiveDate);
    const dayStartUtc = localDateTimeToUtc(effectiveDate, '00:00:00', dealership.timezone);
    const dayEndUtc = localDateTimeToUtc(
      addDaysToDateString(effectiveDate, 1),
      '00:00:00',
      dealership.timezone,
    );

    const [
      baySchedules,
      techRosters,
      dayAppointments,
      dayBlocks,
      awaitingReassignmentRecords,
    ] = await Promise.all([
      this.prisma.bayDailySchedule.findMany({
        where: { dealershipId, workDate },
        include: { serviceBay: true },
        orderBy: { serviceBay: { bayCode: 'asc' } },
      }),
      this.prisma.technicianDailyRoster.findMany({
        where: { dealershipId, workDate },
        include: { technician: true },
        orderBy: { technician: { employeeCode: 'asc' } },
      }),
      this.prisma.appointment.findMany({
        where: {
          dealershipId,
          status: { not: AppointmentStatus.CANCELLED },
          startTime: { lt: dayEndUtc },
          endTime: { gt: dayStartUtc },
        },
        include: APPOINTMENT_DETAIL_INCLUDE,
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.resourceBlock.findMany({
        where: {
          dealershipId,
          isActive: true,
          startTime: { lt: dayEndUtc },
          endTime: { gt: dayStartUtc },
        },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.appointment.findMany({
        where: {
          dealershipId,
          status: AppointmentStatus.AWAITING_REASSIGNMENT,
        },
        include: APPOINTMENT_DETAIL_INCLUDE,
        orderBy: { startTime: 'asc' },
      }),
    ]);

    const mappedDayAppointments = dayAppointments.map((a) => this.toAppointmentDto(a));
    const mappedDayBlocks = dayBlocks.map((b) => this.toResourceBlockDto(b));

    const bayRows = baySchedules.map((row) => ({
      scheduleId: row.id,
      serviceBayId: row.serviceBayId,
      bayCode: row.serviceBay.bayCode,
      bayName: row.serviceBay.name,
      isActive: row.serviceBay.isActive,
      bayStatus: row.bayStatus,
      openTime: row.openTime.toISOString(),
      closeTime: row.closeTime.toISOString(),
      notes: row.notes,
      appointments: mappedDayAppointments.filter((a) => a.serviceBay.id === row.serviceBayId),
      resourceBlocks: mappedDayBlocks.filter((b) => b.serviceBayId === row.serviceBayId),
    }));

    const technicianRows = techRosters.map((row) => ({
      rosterId: row.id,
      technicianId: row.technicianId,
      employeeCode: row.technician.employeeCode,
      fullName: row.technician.fullName,
      skills: row.technician.skills,
      isActive: row.technician.isActive,
      attendanceStatus: row.attendanceStatus,
      shiftStart: row.shiftStart.toISOString(),
      shiftEnd: row.shiftEnd.toISOString(),
      absenceReason: row.absenceReason,
      appointments: mappedDayAppointments.filter(
        (a) => a.technician.id === row.technicianId,
      ),
      resourceBlocks: mappedDayBlocks.filter((b) => b.technicianId === row.technicianId),
    }));

    // Build Pre-Arrival Queue (CONFIRMED + UNVERIFIED)
    let preArrivalCandidates: AppointmentWithRelations[];
    if (query.referenceTime) {
      const refMs = new Date(query.referenceTime).getTime();
      const windowStart = new Date(refMs - 15 * 60_000);
      const windowEnd = new Date(refMs + 90 * 60_000);
      preArrivalCandidates = await this.prisma.appointment.findMany({
        where: {
          dealershipId,
          status: AppointmentStatus.CONFIRMED,
          arrivalConfirmationStatus: ArrivalConfirmationStatus.UNVERIFIED,
          startTime: { gte: windowStart, lte: windowEnd },
        },
        include: APPOINTMENT_DETAIL_INCLUDE,
        orderBy: { startTime: 'asc' },
      });
    } else {
      const defaultOpenUtc = localDateTimeToUtc(
        effectiveDate,
        formatTimeColumnValue(dealership.defaultOpenTime),
        dealership.timezone,
      );
      const defaultCloseUtc = localDateTimeToUtc(
        effectiveDate,
        formatTimeColumnValue(dealership.defaultCloseTime),
        dealership.timezone,
      );
      const isLiveWorkshopHours =
        effectiveDate === todayLocal &&
        now.getTime() >= defaultOpenUtc.getTime() - 90 * 60_000 &&
        now.getTime() <= defaultCloseUtc.getTime();

      preArrivalCandidates = dayAppointments.filter((a) => {
        if (
          a.status !== AppointmentStatus.CONFIRMED ||
          a.arrivalConfirmationStatus !== ArrivalConfirmationStatus.UNVERIFIED
        ) {
          return false;
        }
        if (isLiveWorkshopHours) {
          return (
            a.startTime.getTime() >= now.getTime() - 15 * 60_000 &&
            a.startTime.getTime() <= now.getTime() + 90 * 60_000
          );
        }
        return true;
      });
    }

    const preArrivalQueue = preArrivalCandidates.map((a) => ({
      appointmentId: a.id,
      bookingReference: a.bookingReference,
      startTime: a.startTime.toISOString(),
      endTime: a.endTime.toISOString(),
      customerFullName: a.customer.fullName,
      customerPhone: a.customer.phone,
      vehicleLabel: `${a.vehicle.make} ${a.vehicle.model} (${a.vehicle.licensePlate})`,
      serviceName: a.serviceType.name,
      bayName: a.serviceBay.name,
      technicianFullName: a.technician.fullName,
    }));

    const totalOpenBayMinutes = baySchedules
      .filter((b) => b.bayStatus === BayDailyStatus.OPEN && b.serviceBay.isActive)
      .reduce(
        (acc, b) => acc + Math.round((b.closeTime.getTime() - b.openTime.getTime()) / 60_000),
        0,
      );

    const totalBookedMinutes = dayAppointments.reduce(
      (acc, a) => acc + Math.round((a.endTime.getTime() - a.startTime.getTime()) / 60_000),
      0,
    );

    const bayUtilizationRate =
      totalOpenBayMinutes > 0
        ? Math.min(1, Number((totalBookedMinutes / totalOpenBayMinutes).toFixed(4)))
        : 0;

    return {
      dealership: {
        id: dealership.id,
        code: dealership.code,
        name: dealership.name,
        address: dealership.address,
        timezone: dealership.timezone,
        defaultOpenTime: formatTimeColumnValue(dealership.defaultOpenTime).slice(0, 5),
        defaultCloseTime: formatTimeColumnValue(dealership.defaultCloseTime).slice(0, 5),
        slotStepMinutes: dealership.slotStepMinutes,
      },
      date: effectiveDate,
      metrics: {
        confirmedCount: dayAppointments.filter((a) => a.status === AppointmentStatus.CONFIRMED)
          .length,
        inProgressCount: dayAppointments.filter(
          (a) => a.status === AppointmentStatus.IN_PROGRESS,
        ).length,
        completedCount: dayAppointments.filter((a) => a.status === AppointmentStatus.COMPLETED)
          .length,
        awaitingReassignmentCount: awaitingReassignmentRecords.length,
        pendingPreArrivalCount: preArrivalQueue.length,
        bayUtilizationRate,
      },
      bayRows,
      technicianRows,
      preArrivalQueue,
      awaitingReassignmentQueue: awaitingReassignmentRecords.map((a) =>
        this.toAppointmentDto(a),
      ),
    };
  }

  async createResourceBlock(
    currentUser: JwtPayload,
    dto: CreateResourceBlockDto,
  ): Promise<CreateResourceBlockResponseDto> {
    const dealershipId = this.requireStaffDealershipId(currentUser);

    const hasBay = Boolean(dto.serviceBayId);
    const hasTech = Boolean(dto.technicianId);
    if (hasBay === hasTech) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Provide exactly one of serviceBayId or technicianId.',
      );
    }

    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      endTime.getTime() <= startTime.getTime()
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TIME_WINDOW',
        'endTime must be strictly greater than startTime.',
      );
    }

    const dealership = await this.prisma.dealership.findUniqueOrThrow({
      where: { id: dealershipId },
    });

    if (dto.serviceBayId) {
      const bay = await this.prisma.serviceBay.findUnique({ where: { id: dto.serviceBayId } });
      if (!bay) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ENTITY_NOT_FOUND',
          `ServiceBay "${dto.serviceBayId}" was not found.`,
        );
      }
      this.accessControlService.assertDealershipScope(currentUser, bay.dealershipId);
    }

    if (dto.technicianId) {
      const tech = await this.prisma.technician.findUnique({ where: { id: dto.technicianId } });
      if (!tech) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ENTITY_NOT_FOUND',
          `Technician "${dto.technicianId}" was not found.`,
        );
      }
      this.accessControlService.assertDealershipScope(currentUser, tech.dealershipId);
    }

    const startDateStr = formatLocalDateInTimezone(startTime, dealership.timezone);
    const endDateStr = formatLocalDateInTimezone(
      new Date(endTime.getTime() - 1),
      dealership.timezone,
    );
    const downgradeReason = dto.serviceBayId
      ? `BAY_${dto.blockType}_BLOCK`
      : `TECHNICIAN_${dto.blockType}_BLOCK`;

    const result = await this.prisma.$transaction(
      async (tx) => {
        // Lock daily schedule & roster rows in strict id ASC order to coordinate with concurrent bookings
        await tx.$queryRaw`
          SELECT id FROM bay_daily_schedules
          WHERE dealership_id = ${dealershipId}::uuid
            AND work_date >= ${startDateStr}::date
            AND work_date <= ${endDateStr}::date
          ORDER BY id ASC
          FOR UPDATE
        `;
        await tx.$queryRaw`
          SELECT id FROM technician_daily_rosters
          WHERE dealership_id = ${dealershipId}::uuid
            AND work_date >= ${startDateStr}::date
            AND work_date <= ${endDateStr}::date
          ORDER BY id ASC
          FOR UPDATE
        `;

        const block = await tx.resourceBlock.create({
          data: {
            dealershipId,
            serviceBayId: dto.serviceBayId ?? null,
            technicianId: dto.technicianId ?? null,
            startTime,
            endTime,
            blockType: dto.blockType,
            reason: dto.reason,
            createdByUserId: currentUser.sub,
            isActive: true,
          },
        });

        const overlappingConfirmed = await tx.appointment.findMany({
          where: {
            dealershipId,
            status: AppointmentStatus.CONFIRMED,
            ...(dto.serviceBayId ? { serviceBayId: dto.serviceBayId } : {}),
            ...(dto.technicianId ? { technicianId: dto.technicianId } : {}),
            startTime: { lt: endTime },
            endTime: { gt: startTime },
          },
          select: { id: true },
        });

        const impactedIds = overlappingConfirmed.map((a) => a.id);
        let impactedRecords: AppointmentWithRelations[] = [];

        if (impactedIds.length > 0) {
          await tx.appointment.updateMany({
            where: { id: { in: impactedIds } },
            data: {
              status: AppointmentStatus.AWAITING_REASSIGNMENT,
              reassignmentReason: downgradeReason,
            },
          });

          impactedRecords = await tx.appointment.findMany({
            where: { id: { in: impactedIds } },
            include: APPOINTMENT_DETAIL_INCLUDE,
            orderBy: { startTime: 'asc' },
          });
        }

        return { block, impactedRecords };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 10_000,
        timeout: 15_000,
      },
    );

    return {
      resourceBlock: this.toResourceBlockDto(result.block),
      impactedAppointments: result.impactedRecords.map((r) => this.toAppointmentDto(r)),
    };
  }

  async deactivateResourceBlock(
    currentUser: JwtPayload,
    blockId: string,
  ): Promise<ResourceBlockItemDto> {
    const existing = await this.prisma.resourceBlock.findUnique({ where: { id: blockId } });
    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `ResourceBlock "${blockId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    const updated = await this.prisma.resourceBlock.update({
      where: { id: blockId },
      data: { isActive: false },
    });

    return this.toResourceBlockDto(updated);
  }

  async updateTechnicianRoster(
    currentUser: JwtPayload,
    rosterId: string,
    dto: UpdateTechnicianRosterDto,
  ): Promise<{
    roster: {
      id: string;
      technicianId: string;
      workDate: string;
      attendanceStatus: RosterAttendanceStatus;
      absenceReason: string | null;
    };
    impactedAppointments: AppointmentResponseDto[];
  }> {
    const existing = await this.prisma.technicianDailyRoster.findUnique({
      where: { id: rosterId },
      include: { dealership: true },
    });

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `TechnicianDailyRoster "${rosterId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    const workDateStr = formatDateColumnValue(existing.workDate);
    const dayStartUtc = localDateTimeToUtc(
      workDateStr,
      '00:00:00',
      existing.dealership.timezone,
    );
    const dayEndUtc = localDateTimeToUtc(
      addDaysToDateString(workDateStr, 1),
      '00:00:00',
      existing.dealership.timezone,
    );

    const isUnavailable =
      dto.attendanceStatus === RosterAttendanceStatus.SICK_LEAVE ||
      dto.attendanceStatus === RosterAttendanceStatus.OFF;

    const downgradeReason =
      dto.attendanceStatus === RosterAttendanceStatus.SICK_LEAVE
        ? 'TECHNICIAN_SICK_LEAVE'
        : 'TECHNICIAN_OFF_DUTY';

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM bay_daily_schedules
        WHERE dealership_id = ${existing.dealershipId}::uuid
          AND work_date = ${workDateStr}::date
        ORDER BY id ASC
        FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM technician_daily_rosters
        WHERE dealership_id = ${existing.dealershipId}::uuid
          AND work_date = ${workDateStr}::date
        ORDER BY id ASC
        FOR UPDATE
      `;

      const updatedRoster = await tx.technicianDailyRoster.update({
        where: { id: rosterId },
        data: {
          attendanceStatus: dto.attendanceStatus,
          absenceReason: isUnavailable ? (dto.absenceReason ?? downgradeReason) : null,
        },
      });

      let impactedRecords: AppointmentWithRelations[] = [];
      if (isUnavailable) {
        const overlappingConfirmed = await tx.appointment.findMany({
          where: {
            dealershipId: existing.dealershipId,
            technicianId: existing.technicianId,
            status: AppointmentStatus.CONFIRMED,
            startTime: { lt: dayEndUtc },
            endTime: { gt: dayStartUtc },
          },
          select: { id: true },
        });

        const impactedIds = overlappingConfirmed.map((a) => a.id);
        if (impactedIds.length > 0) {
          await tx.appointment.updateMany({
            where: { id: { in: impactedIds } },
            data: {
              status: AppointmentStatus.AWAITING_REASSIGNMENT,
              reassignmentReason: downgradeReason,
            },
          });

          impactedRecords = await tx.appointment.findMany({
            where: { id: { in: impactedIds } },
            include: APPOINTMENT_DETAIL_INCLUDE,
            orderBy: { startTime: 'asc' },
          });
        }
      }

      return { updatedRoster, impactedRecords };
    });

    return {
      roster: {
        id: result.updatedRoster.id,
        technicianId: result.updatedRoster.technicianId,
        workDate: formatDateColumnValue(result.updatedRoster.workDate),
        attendanceStatus: result.updatedRoster.attendanceStatus,
        absenceReason: result.updatedRoster.absenceReason,
      },
      impactedAppointments: result.impactedRecords.map((r) => this.toAppointmentDto(r)),
    };
  }

  async updateTechnicianActive(
    currentUser: JwtPayload,
    technicianId: string,
    dto: UpdateTechnicianActiveDto,
  ): Promise<{
    technician: { id: string; employeeCode: string; fullName: string; isActive: boolean };
    impactedAppointments: AppointmentResponseDto[];
  }> {
    const existing = await this.prisma.technician.findUnique({ where: { id: technicianId } });
    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Technician "${technicianId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedTech = await tx.technician.update({
        where: { id: technicianId },
        data: { isActive: dto.isActive },
      });

      let impactedRecords: AppointmentWithRelations[] = [];
      if (!dto.isActive) {
        const upcomingConfirmed = await tx.appointment.findMany({
          where: {
            dealershipId: existing.dealershipId,
            technicianId,
            status: AppointmentStatus.CONFIRMED,
            startTime: { gte: new Date() },
          },
          select: { id: true },
        });
        const impactedIds = upcomingConfirmed.map((a) => a.id);
        if (impactedIds.length > 0) {
          await tx.appointment.updateMany({
            where: { id: { in: impactedIds } },
            data: {
              status: AppointmentStatus.AWAITING_REASSIGNMENT,
              reassignmentReason: 'TECHNICIAN_INACTIVE',
            },
          });
          impactedRecords = await tx.appointment.findMany({
            where: { id: { in: impactedIds } },
            include: APPOINTMENT_DETAIL_INCLUDE,
            orderBy: { startTime: 'asc' },
          });
        }
      }

      return { updatedTech, impactedRecords };
    });

    return {
      technician: {
        id: result.updatedTech.id,
        employeeCode: result.updatedTech.employeeCode,
        fullName: result.updatedTech.fullName,
        isActive: result.updatedTech.isActive,
      },
      impactedAppointments: result.impactedRecords.map((r) => this.toAppointmentDto(r)),
    };
  }

  async updateBaySchedule(
    currentUser: JwtPayload,
    scheduleId: string,
    dto: UpdateBayScheduleDto,
  ): Promise<{
    schedule: { id: string; serviceBayId: string; workDate: string; bayStatus: BayDailyStatus; notes: string | null };
    impactedAppointments: AppointmentResponseDto[];
  }> {
    const existing = await this.prisma.bayDailySchedule.findUnique({
      where: { id: scheduleId },
      include: { dealership: true },
    });
    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `BayDailySchedule "${scheduleId}" was not found.`,
      );
    }

    this.accessControlService.assertDealershipScope(currentUser, existing.dealershipId);

    const workDateStr = formatDateColumnValue(existing.workDate);
    const dayStartUtc = localDateTimeToUtc(
      workDateStr,
      '00:00:00',
      existing.dealership.timezone,
    );
    const dayEndUtc = localDateTimeToUtc(
      addDaysToDateString(workDateStr, 1),
      '00:00:00',
      existing.dealership.timezone,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM bay_daily_schedules
        WHERE dealership_id = ${existing.dealershipId}::uuid
          AND work_date = ${workDateStr}::date
        ORDER BY id ASC
        FOR UPDATE
      `;

      const updatedSchedule = await tx.bayDailySchedule.update({
        where: { id: scheduleId },
        data: {
          bayStatus: dto.bayStatus,
          notes: dto.notes ?? null,
        },
      });

      let impactedRecords: AppointmentWithRelations[] = [];
      if (dto.bayStatus !== BayDailyStatus.OPEN) {
        const overlappingConfirmed = await tx.appointment.findMany({
          where: {
            dealershipId: existing.dealershipId,
            serviceBayId: existing.serviceBayId,
            status: AppointmentStatus.CONFIRMED,
            startTime: { lt: dayEndUtc },
            endTime: { gt: dayStartUtc },
          },
          select: { id: true },
        });
        const impactedIds = overlappingConfirmed.map((a) => a.id);
        if (impactedIds.length > 0) {
          await tx.appointment.updateMany({
            where: { id: { in: impactedIds } },
            data: {
              status: AppointmentStatus.AWAITING_REASSIGNMENT,
              reassignmentReason: `BAY_${dto.bayStatus}`,
            },
          });
          impactedRecords = await tx.appointment.findMany({
            where: { id: { in: impactedIds } },
            include: APPOINTMENT_DETAIL_INCLUDE,
            orderBy: { startTime: 'asc' },
          });
        }
      }

      return { updatedSchedule, impactedRecords };
    });

    return {
      schedule: {
        id: result.updatedSchedule.id,
        serviceBayId: result.updatedSchedule.serviceBayId,
        workDate: formatDateColumnValue(result.updatedSchedule.workDate),
        bayStatus: result.updatedSchedule.bayStatus,
        notes: result.updatedSchedule.notes,
      },
      impactedAppointments: result.impactedRecords.map((r) => this.toAppointmentDto(r)),
    };
  }

  async addDealershipHoliday(
    currentUser: JwtPayload,
    dto: CreateDealershipHolidayDto,
  ): Promise<{ id: string; dealershipId: string; holidayDate: string; name: string }> {
    const dealershipId = this.requireStaffDealershipId(currentUser);
    const dealership = await this.prisma.dealership.findUniqueOrThrow({
      where: { id: dealershipId },
    });

    const holidayDate = parseDateColumnValue(dto.holidayDate);
    const dayStartUtc = localDateTimeToUtc(dto.holidayDate, '00:00:00', dealership.timezone);
    const dayEndUtc = localDateTimeToUtc(
      addDaysToDateString(dto.holidayDate, 1),
      '00:00:00',
      dealership.timezone,
    );

    const activeAppointmentsCount = await this.prisma.appointment.count({
      where: {
        dealershipId,
        status: {
          in: [
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.AWAITING_REASSIGNMENT,
            AppointmentStatus.IN_PROGRESS,
          ],
        },
        startTime: { lt: dayEndUtc },
        endTime: { gt: dayStartUtc },
      },
    });

    if (activeAppointmentsCount > 0) {
      throw new DomainException(
        HttpStatus.CONFLICT,
        'HAS_ACTIVE_APPOINTMENTS',
        `Cannot register holiday on ${dto.holidayDate}: ${activeAppointmentsCount} active appointment(s) must be rescheduled or cancelled first.`,
      );
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      const holiday = await tx.dealershipHoliday.upsert({
        where: {
          dealershipId_holidayDate: {
            dealershipId,
            holidayDate,
          },
        },
        update: { name: dto.name },
        create: {
          dealershipId,
          holidayDate,
          name: dto.name,
        },
      });

      await tx.bayDailySchedule.updateMany({
        where: { dealershipId, workDate: holidayDate },
        data: {
          bayStatus: BayDailyStatus.CLOSED_HOLIDAY,
          notes: `Holiday: ${dto.name}`,
        },
      });

      await tx.technicianDailyRoster.updateMany({
        where: { dealershipId, workDate: holidayDate },
        data: {
          attendanceStatus: RosterAttendanceStatus.OFF,
          absenceReason: `Holiday: ${dto.name}`,
        },
      });

      return holiday;
    });

    return {
      id: saved.id,
      dealershipId: saved.dealershipId,
      holidayDate: formatDateColumnValue(saved.holidayDate),
      name: saved.name,
    };
  }

  private requireStaffDealershipId(currentUser: JwtPayload): string {
    if (!currentUser.dealershipId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'Workshop staff dealership scope is required.',
      );
    }
    this.accessControlService.assertDealershipScope(currentUser, currentUser.dealershipId);
    return currentUser.dealershipId;
  }

  private toResourceBlockDto(block: {
    id: string;
    dealershipId: string;
    serviceBayId: string | null;
    technicianId: string | null;
    startTime: Date;
    endTime: Date;
    blockType: ResourceBlockItemDto['blockType'];
    reason: string;
    isActive: boolean;
  }): ResourceBlockItemDto {
    return {
      id: block.id,
      dealershipId: block.dealershipId,
      serviceBayId: block.serviceBayId,
      technicianId: block.technicianId,
      startTime: block.startTime.toISOString(),
      endTime: block.endTime.toISOString(),
      blockType: block.blockType,
      reason: block.reason,
      isActive: block.isActive,
    };
  }

  private toAppointmentDto(record: AppointmentWithRelations): AppointmentResponseDto {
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
