import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AppointmentStatus,
  BayDailyStatus,
  RosterAttendanceStatus,
  UserRole,
} from '@prisma/client';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { DomainException } from '../common/errors/domain.exception';
import {
  addDaysToDateString,
  formatLocalDateInTimezone,
  localDateTimeToUtc,
  parseDateColumnValue,
} from '../common/time/timezone.util';
import { AppEnv } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import {
  AvailabilityResponseDto,
  CheckAvailabilityQueryDto,
} from './dto/availability.dto';
import {
  OccupiedInterval,
  sweepContinuousAvailableSlots,
} from './interval-allocation.engine';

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
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async checkAvailability(
    query: CheckAvailabilityQueryDto,
    currentUser?: JwtPayload,
    referenceNow: Date = new Date(),
  ): Promise<AvailabilityResponseDto> {
    const [dealership, serviceType] = await Promise.all([
      this.prisma.dealership.findUnique({ where: { id: query.dealershipId } }),
      this.prisma.serviceType.findUnique({ where: { id: query.serviceTypeId } }),
    ]);

    if (!dealership || !dealership.isActive) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Dealership "${query.dealershipId}" was not found or is inactive.`,
      );
    }

    if (!serviceType || !serviceType.isActive) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `ServiceType "${query.serviceTypeId}" was not found or is inactive.`,
      );
    }

    if (query.vehicleId) {
      const vehicle = await this.prisma.vehicle.findUnique({
        where: { id: query.vehicleId },
        select: { id: true, powertrain: true },
      });
      if (!vehicle) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ENTITY_NOT_FOUND',
          `Vehicle "${query.vehicleId}" was not found.`,
        );
      }
      if (!serviceType.compatiblePowertrains.includes(vehicle.powertrain)) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'INCOMPATIBLE_VEHICLE_POWERTRAIN',
          `Service package "${serviceType.code}" does not support "${vehicle.powertrain}" vehicles.`,
        );
      }
    }

    const maxHorizonDays = this.configService.get('MAX_BOOKING_HORIZON_DAYS', { infer: true });
    const minAdvanceMinutes = this.configService.get('MIN_CUSTOMER_ADVANCE_MINUTES', {
      infer: true,
    });

    const todayLocal = formatLocalDateInTimezone(referenceNow, dealership.timezone);
    const maxDateLocal = addDaysToDateString(todayLocal, maxHorizonDays);

    if (query.date < todayLocal || query.date > maxDateLocal) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'OUTSIDE_BOOKING_HORIZON',
        `Requested date "${query.date}" must be between "${todayLocal}" and "${maxDateLocal}".`,
      );
    }

    const workDate = parseDateColumnValue(query.date);
    const nextDateStr = addDaysToDateString(query.date, 1);
    const dayStartUtc = localDateTimeToUtc(query.date, '00:00:00', dealership.timezone);
    const dayEndUtc = localDateTimeToUtc(nextDateStr, '00:00:00', dealership.timezone);

    const [openBayRows, qualifiedTechRows, activeAppointments, activeBlocks] =
      await Promise.all([
        this.prisma.bayDailySchedule.findMany({
          where: {
            dealershipId: dealership.id,
            workDate,
            bayStatus: BayDailyStatus.OPEN,
            serviceBay: { isActive: true },
          },
          include: {
            serviceBay: {
              select: { id: true, bayCode: true, name: true },
            },
          },
        }),
        this.prisma.technicianDailyRoster.findMany({
          where: {
            dealershipId: dealership.id,
            workDate,
            attendanceStatus: { in: ON_DUTY_ROSTER_STATUSES },
            technician: {
              isActive: true,
              skills: { has: serviceType.requiredSkill },
            },
          },
          include: {
            technician: {
              select: { id: true, employeeCode: true, fullName: true, skills: true },
            },
          },
        }),
        this.prisma.appointment.findMany({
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
        this.prisma.resourceBlock.findMany({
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

    const isSameDealershipStaff =
      currentUser !== undefined &&
      currentUser.role !== UserRole.CUSTOMER &&
      currentUser.dealershipId === dealership.id;

    const minStartMs = isSameDealershipStaff
      ? referenceNow.getTime()
      : referenceNow.getTime() + minAdvanceMinutes * 60_000;

    const occupiedIntervals: OccupiedInterval[] = [
      ...activeAppointments.map((a) => ({
        serviceBayId: a.serviceBayId,
        technicianId: a.technicianId,
        startTimeMs: a.startTime.getTime(),
        endTimeMs: a.endTime.getTime(),
      })),
      ...activeBlocks.map((b) => ({
        serviceBayId: b.serviceBayId,
        technicianId: b.technicianId,
        startTimeMs: b.startTime.getTime(),
        endTimeMs: b.endTime.getTime(),
      })),
    ];

    const availableSlots = sweepContinuousAvailableSlots({
      timezone: dealership.timezone,
      durationMinutes: serviceType.durationMinutes,
      slotStepMinutes: dealership.slotStepMinutes,
      minStartMs,
      openBays: openBayRows.map((row) => ({
        serviceBayId: row.serviceBayId,
        bayCode: row.serviceBay.bayCode,
        bayName: row.serviceBay.name,
        openTimeMs: row.openTime.getTime(),
        closeTimeMs: row.closeTime.getTime(),
      })),
      qualifiedTechs: qualifiedTechRows.map((row) => ({
        technicianId: row.technicianId,
        employeeCode: row.technician.employeeCode,
        fullName: row.technician.fullName,
        skillsCount: row.technician.skills.length,
        shiftStartMs: row.shiftStart.getTime(),
        shiftEndMs: row.shiftEnd.getTime(),
      })),
      occupiedIntervals,
    });

    return {
      dealershipId: dealership.id,
      dealershipCode: dealership.code,
      serviceType: {
        id: serviceType.id,
        code: serviceType.code,
        name: serviceType.name,
        durationMinutes: serviceType.durationMinutes,
        requiredSkill: serviceType.requiredSkill,
      },
      date: query.date,
      timezone: dealership.timezone,
      availableSlots,
    };
  }
}
