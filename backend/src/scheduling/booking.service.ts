import * as crypto from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  AppointmentStatus,
  ArrivalConfirmationStatus,
  BookingChannel,
  Prisma,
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
} from '../common/time/timezone.util';
import { AppEnv } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import {
  APPOINTMENT_EVENTS,
  AppointmentEmailEventPayload,
} from '../notifications/appointment-events';
import { BookingOutcomeMetric, MetricsService } from '../observability/metrics.service';
import {
  AppointmentResponseDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  ListAppointmentsQueryDto,
} from './dto/appointment.dto';
import {
  BayScheduleWindow,
  OccupiedInterval,
  selectOptimalBayAndTechnician,
  TechRosterWindow,
} from './interval-allocation.engine';

interface LockedBayScheduleRow {
  id: string;
  serviceBayId: string;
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

@Injectable()
export class BookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly accessControlService: AccessControlService,
    private readonly eventEmitter: EventEmitter2,
    private readonly metricsService: MetricsService,
  ) {}

  async createAppointment(
    currentUser: JwtPayload,
    dto: CreateAppointmentDto,
    referenceNow: Date = new Date(),
  ): Promise<AppointmentResponseDto> {
    if (currentUser.role !== UserRole.CUSTOMER) {
      this.accessControlService.assertDealershipScope(currentUser, dto.dealershipId);
    } else if (dto.customerId && dto.customerId !== currentUser.sub) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_RESOURCE_OWNERSHIP',
        'Customers cannot book appointments on behalf of another user.',
      );
    }

    const startTime = new Date(dto.startTime);
    if (Number.isNaN(startTime.getTime())) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TIME_WINDOW',
        'startTime must be a valid ISO-8601 timestamp.',
      );
    }

    const [dealership, serviceType, vehicle] = await Promise.all([
      this.prisma.dealership.findUnique({ where: { id: dto.dealershipId } }),
      this.prisma.serviceType.findUnique({ where: { id: dto.serviceTypeId } }),
      this.prisma.vehicle.findUnique({
        where: { id: dto.vehicleId },
        select: { id: true, customerId: true, powertrain: true },
      }),
    ]);

    if (!dealership || !dealership.isActive) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Dealership "${dto.dealershipId}" was not found or is inactive.`,
      );
    }
    if (!serviceType || !serviceType.isActive) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `ServiceType "${dto.serviceTypeId}" was not found or is inactive.`,
      );
    }
    if (!vehicle) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Vehicle "${dto.vehicleId}" was not found.`,
      );
    }

    // 4-Way Ownership Verification (Customer <-> Vehicle)
    let effectiveCustomerId: string;
    let effectiveChannel: BookingChannel;

    if (currentUser.role === UserRole.CUSTOMER) {
      if (vehicle.customerId !== currentUser.sub) {
        throw new DomainException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_RESOURCE_OWNERSHIP',
          'Selected vehicle does not belong to the authenticated customer.',
        );
      }
      effectiveCustomerId = currentUser.sub;
      effectiveChannel =
        dto.bookingChannel === BookingChannel.AI_CHAT
          ? BookingChannel.AI_CHAT
          : BookingChannel.WEB;
    } else {
      if (dto.customerId && dto.customerId !== vehicle.customerId) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VEHICLE_CUSTOMER_MISMATCH',
          'Provided customerId does not own the selected vehicle.',
        );
      }
      effectiveCustomerId = vehicle.customerId;
      effectiveChannel = dto.bookingChannel ?? BookingChannel.WALK_IN;
    }

    // Powertrain Compatibility Check
    if (!serviceType.compatiblePowertrains.includes(vehicle.powertrain)) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'INCOMPATIBLE_VEHICLE_POWERTRAIN',
        `Service package "${serviceType.code}" is not compatible with "${vehicle.powertrain}" vehicles.`,
      );
    }

    const endTime = new Date(startTime.getTime() + serviceType.durationMinutes * 60_000);
    const workDateStr = formatLocalDateInTimezone(startTime, dealership.timezone);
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
      startTime.getTime() < minAllowedStartMs ||
      workDateStr < todayLocal ||
      workDateStr > maxDateLocal
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'OUTSIDE_BOOKING_HORIZON',
        'Requested appointment start time falls outside the allowed booking horizon.',
      );
    }

    // Check default dealership operating window before acquiring row locks
    const defaultOpenUtc = localDateTimeToUtc(
      workDateStr,
      formatTimeColumnValue(dealership.defaultOpenTime),
      dealership.timezone,
    );
    const defaultCloseUtc = localDateTimeToUtc(
      workDateStr,
      formatTimeColumnValue(dealership.defaultCloseTime),
      dealership.timezone,
    );

    if (
      startTime.getTime() < defaultOpenUtc.getTime() ||
      endTime.getTime() > defaultCloseUtc.getTime()
    ) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'OUTSIDE_OPERATING_HOURS',
        'Requested service window exceeds dealership operating hours.',
      );
    }

    const nextDateStr = addDaysToDateString(workDateStr, 1);
    const dayStartUtc = localDateTimeToUtc(workDateStr, '00:00:00', dealership.timezone);
    const dayEndUtc = localDateTimeToUtc(nextDateStr, '00:00:00', dealership.timezone);
    const bookingReference = this.generateBookingReference(workDateStr);

    let createdRecord: AppointmentWithRelations;
    const txStartedAt = Date.now();

    try {
      createdRecord = await this.prisma.$transaction(
        async (tx) => {
          // 1. Deadlock-free Lock Step 1: bay_daily_schedules strictly ordered by id ASC
          const lockedBayRows = await tx.$queryRaw<LockedBayScheduleRow[]>`
            SELECT
              bds.id,
              bds.service_bay_id AS "serviceBayId",
              bds.open_time AS "openTime",
              bds.close_time AS "closeTime",
              bds.bay_status::text AS "bayStatus",
              sb.bay_code AS "bayCode",
              sb.name AS "bayName",
              sb.is_active AS "bayIsActive"
            FROM bay_daily_schedules bds
            INNER JOIN service_bays sb ON sb.id = bds.service_bay_id
            WHERE bds.dealership_id = ${dealership.id}::uuid
              AND bds.work_date = ${workDateStr}::date
            ORDER BY bds.id ASC
            FOR UPDATE OF bds
          `;

          if (
            lockedBayRows.length === 0 ||
            lockedBayRows.every((row) => row.bayStatus === 'CLOSED_HOLIDAY')
          ) {
            throw new DomainException(
              HttpStatus.BAD_REQUEST,
              'OUTSIDE_OPERATING_HOURS',
              `Dealership "${dealership.code}" is closed on ${workDateStr}.`,
            );
          }

          // 2. Deadlock-free Lock Step 2: technician_daily_rosters strictly ordered by id ASC
          const lockedTechRows = await tx.$queryRaw<LockedTechRosterRow[]>`
            SELECT
              tdr.id,
              tdr.technician_id AS "technicianId",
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
              AND tdr.work_date = ${workDateStr}::date
            ORDER BY tdr.id ASC
            FOR UPDATE OF tdr
          `;

          // 3. Re-read committed appointments & resource blocks inside the lock
          const [activeAppointments, activeBlocks] = await Promise.all([
            tx.appointment.findMany({
              where: {
                dealershipId: dealership.id,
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
            tx.resourceBlock.findMany({
              where: {
                dealershipId: dealership.id,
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

          const openBays: BayScheduleWindow[] = lockedBayRows
            .filter((row) => row.bayStatus === 'OPEN' && row.bayIsActive)
            .map((row) => ({
              serviceBayId: row.serviceBayId,
              bayCode: row.bayCode,
              bayName: row.bayName,
              openTimeMs: row.openTime.getTime(),
              closeTimeMs: row.closeTime.getTime(),
            }));

          const qualifiedTechs: TechRosterWindow[] = lockedTechRows
            .filter(
              (row) =>
                (row.attendanceStatus === 'SCHEDULED' ||
                  row.attendanceStatus === 'ON_DUTY') &&
                row.techIsActive &&
                row.hasRequiredSkill,
            )
            .map((row) => ({
              technicianId: row.technicianId,
              employeeCode: row.employeeCode,
              fullName: row.fullName,
              skillsCount: Number(row.skillsCount),
              shiftStartMs: row.shiftStart.getTime(),
              shiftEndMs: row.shiftEnd.getTime(),
            }));

          const activeAppointmentIntervals: OccupiedInterval[] = activeAppointments.map(
            (a) => ({
              serviceBayId: a.serviceBayId,
              technicianId: a.technicianId,
              startTimeMs: a.startTime.getTime(),
              endTimeMs: a.endTime.getTime(),
            }),
          );

          const activeBlockIntervals: OccupiedInterval[] = activeBlocks.map((b) => ({
            serviceBayId: b.serviceBayId,
            technicianId: b.technicianId,
            startTimeMs: b.startTime.getTime(),
            endTimeMs: b.endTime.getTime(),
          }));

          const allocation = selectOptimalBayAndTechnician({
            startTimeMs: startTime.getTime(),
            endTimeMs: endTime.getTime(),
            openBays,
            qualifiedTechs,
            activeAppointments: activeAppointmentIntervals,
            activeBlocks: activeBlockIntervals,
          });

          if (!allocation.ok) {
            const msg =
              allocation.failureCode === 'NO_SERVICE_BAY_AVAILABLE'
                ? 'No open service bay is continuously available for the requested duration.'
                : `No qualified technician with "${serviceType.requiredSkill}" is continuously available for the requested duration.`;
            throw new DomainException(HttpStatus.CONFLICT, allocation.failureCode, msg);
          }

          return tx.appointment.create({
            data: {
              bookingReference,
              dealershipId: dealership.id,
              customerId: effectiveCustomerId,
              vehicleId: vehicle.id,
              serviceBayId: allocation.selectedBay.serviceBayId,
              technicianId: allocation.selectedTechnician.technicianId,
              serviceTypeId: serviceType.id,
              startTime,
              endTime,
              status: AppointmentStatus.CONFIRMED,
              arrivalConfirmationStatus: ArrivalConfirmationStatus.UNVERIFIED,
              bookingChannel: effectiveChannel,
              customerNotes: dto.customerNotes ?? null,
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
      this.metricsService.recordBookingAttempt(
        effectiveChannel,
        'confirmed',
        Date.now() - txStartedAt,
      );
    } catch (error: unknown) {
      const txElapsed = Date.now() - txStartedAt;
      if (error instanceof DomainException) {
        const outcome: BookingOutcomeMetric =
          error.errorCode === 'NO_SERVICE_BAY_AVAILABLE'
            ? 'conflict_no_bay'
            : error.errorCode === 'NO_QUALIFIED_TECHNICIAN_AVAILABLE'
              ? 'conflict_no_tech'
              : error.errorCode === 'SLOT_CONFLICT'
                ? 'conflict_slot'
                : 'rejected_4xx';
        this.metricsService.recordBookingAttempt(effectiveChannel, outcome, txElapsed);
        throw error;
      }
      try {
        this.mapDatabaseConstraintError(error);
      } catch (mappedError: unknown) {
        if (mappedError instanceof DomainException) {
          this.metricsService.recordBookingAttempt(effectiveChannel, 'conflict_slot', txElapsed);
        }
        throw mappedError;
      }
      throw error;
    }

    // 4. Post-Commit Async Email Notification (Fire-and-Forget, Fault Isolated)
    this.emitAppointmentEmailEvent(APPOINTMENT_EVENTS.CONFIRMED, createdRecord);

    return this.toAppointmentResponseDto(createdRecord);
  }

  async listAppointments(
    currentUser: JwtPayload,
    query: ListAppointmentsQueryDto,
  ): Promise<AppointmentResponseDto[]> {
    const where: Prisma.AppointmentWhereInput = {};

    if (currentUser.role === UserRole.CUSTOMER) {
      where.customerId = currentUser.sub;
    } else {
      if (!currentUser.dealershipId) {
        throw new DomainException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_DEALERSHIP_SCOPE',
          'Staff account has no assigned dealership.',
        );
      }
      where.dealershipId = currentUser.dealershipId;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.date) {
      const targetDealership = currentUser.dealershipId
        ? await this.prisma.dealership.findUnique({ where: { id: currentUser.dealershipId } })
        : null;
      const tz = targetDealership?.timezone ?? 'Asia/Ho_Chi_Minh';
      const dayStartUtc = localDateTimeToUtc(query.date, '00:00:00', tz);
      const dayEndUtc = localDateTimeToUtc(addDaysToDateString(query.date, 1), '00:00:00', tz);
      where.startTime = { gte: dayStartUtc, lt: dayEndUtc };
    }

    const records = await this.prisma.appointment.findMany({
      where,
      include: APPOINTMENT_DETAIL_INCLUDE,
      orderBy: { startTime: 'asc' },
    });

    return records.map((r) => this.toAppointmentResponseDto(r));
  }

  async getAppointmentById(
    currentUser: JwtPayload,
    appointmentId: string,
  ): Promise<AppointmentResponseDto> {
    const record = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: APPOINTMENT_DETAIL_INCLUDE,
    });

    if (!record) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    this.assertAppointmentAccess(currentUser, record);
    return this.toAppointmentResponseDto(record);
  }

  async cancelAppointment(
    currentUser: JwtPayload,
    appointmentId: string,
    dto: CancelAppointmentDto,
  ): Promise<AppointmentResponseDto> {
    const existing = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: APPOINTMENT_DETAIL_INCLUDE,
    });

    if (!existing) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${appointmentId}" was not found.`,
      );
    }

    this.assertAppointmentAccess(currentUser, existing);

    const updatedRecord = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status::text AS status
        FROM appointments
        WHERE id = ${appointmentId}::uuid
        FOR UPDATE
      `;

      const currentStatus = locked[0]?.status;
      if (
        currentStatus !== AppointmentStatus.CONFIRMED &&
        currentStatus !== AppointmentStatus.AWAITING_REASSIGNMENT
      ) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'INVALID_STATUS_TRANSITION',
          `Cannot cancel an appointment in status "${String(currentStatus)}".`,
        );
      }

      return tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: AppointmentStatus.CANCELLED,
          cancelledReason: dto.reason ?? null,
          cancelledAt: new Date(),
          reassignmentReason: null,
        },
        include: APPOINTMENT_DETAIL_INCLUDE,
      });
    });

    // Post-Commit Async Email Notification (Invariant #7 already released resources at COMMIT)
    this.emitAppointmentEmailEvent(APPOINTMENT_EVENTS.CANCELLED, updatedRecord);

    return this.toAppointmentResponseDto(updatedRecord);
  }

  private assertAppointmentAccess(
    currentUser: JwtPayload,
    appointment: { customerId: string; dealershipId: string },
  ): void {
    if (currentUser.role === UserRole.CUSTOMER) {
      this.accessControlService.assertCustomerOwnershipOrStaff(
        currentUser,
        appointment.customerId,
      );
      return;
    }
    this.accessControlService.assertDealershipScope(currentUser, appointment.dealershipId);
  }

  private generateBookingReference(workDateStr: string): string {
    const compactDate = workDateStr.replace(/-/g, '');
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `KLP-${compactDate}-${suffix}`;
  }

  private mapDatabaseConstraintError(error: unknown): void {
    const rawMessage = error instanceof Error ? error.message : String(error);

    // PostgreSQL 23P01 GiST Exclusion Violation or Serialization Conflict
    if (
      rawMessage.includes('23P01') ||
      rawMessage.includes('excl_no_bay_double_booking') ||
      rawMessage.includes('excl_no_tech_double_booking') ||
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')
    ) {
      throw new DomainException(
        HttpStatus.CONFLICT,
        'SLOT_CONFLICT',
        'Selected time window conflicted with a concurrent booking.',
      );
    }

    if (rawMessage.includes('fk_appointment_vehicle_owner')) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VEHICLE_CUSTOMER_MISMATCH',
        'Vehicle does not belong to the specified customer.',
      );
    }
  }

  private emitAppointmentEmailEvent(
    eventName: typeof APPOINTMENT_EVENTS.CONFIRMED | typeof APPOINTMENT_EVENTS.CANCELLED,
    record: AppointmentWithRelations,
  ): void {
    const payload: AppointmentEmailEventPayload = {
      appointmentId: record.id,
      bookingReference: record.bookingReference,
      customerEmail: record.customer.email,
      customerFullName: record.customer.fullName,
      dealershipName: record.dealership.name,
      dealershipAddress: record.dealership.address,
      dealershipTimezone: record.dealership.timezone,
      vehicleLabel: `${record.vehicle.make} ${record.vehicle.model} (${record.vehicle.licensePlate})`,
      serviceName: record.serviceType.name,
      durationMinutes: record.serviceType.durationMinutes,
      startTimeIso: record.startTime.toISOString(),
      endTimeIso: record.endTime.toISOString(),
      bayName: record.serviceBay.name,
      bayCode: record.serviceBay.bayCode,
      technicianFullName: record.technician.fullName,
      technicianCode: record.technician.employeeCode,
      cancelledReason: record.cancelledReason,
    };

    this.eventEmitter.emit(eventName, payload);
  }

  private toAppointmentResponseDto(record: AppointmentWithRelations): AppointmentResponseDto {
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
