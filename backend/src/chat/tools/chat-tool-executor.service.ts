import { HttpStatus, Injectable } from '@nestjs/common';
import { BookingChannel, PowertrainType } from '@prisma/client';
import { z } from 'zod';
import { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { DomainException } from '../../common/errors/domain.exception';
import {
  addDaysToDateString,
  formatLocalTimeHHMM,
  getIsoWeekday,
} from '../../common/time/timezone.util';
import { PrismaService } from '../../database/prisma.service';
import { AvailabilityService } from '../../scheduling/availability.service';
import { BookingService } from '../../scheduling/booking.service';
import { AppointmentResponseDto } from '../../scheduling/dto/appointment.dto';
import {
  AlternativeSlotSuggestion,
  PendingBookingProposal,
} from '../interfaces/chat.interfaces';
import { HybridRagService, RagGuideChunkMatch } from '../rag/hybrid-rag.service';

export const searchServiceGuidesToolSchema = z.object({
  query: z.string().min(1).max(500),
  vehiclePowertrain: z.nativeEnum(PowertrainType).optional(),
});

export const checkSlotAvailabilityToolSchema = z.object({
  dealershipCode: z.string().min(2).max(32),
  serviceCode: z.string().min(2).max(64),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vehicleId: z.string().uuid().optional(),
  preferredLocalTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

export const createConfirmedAppointmentToolSchema = z.object({
  dealershipCode: z.string().min(2).max(32),
  vehicleId: z.string().uuid(),
  serviceCode: z.string().min(2).max(64),
  startTimeIso: z.string().datetime({ offset: true }),
  customerNotes: z.string().max(500).optional(),
});

export const cancelMyAppointmentToolSchema = z.object({
  bookingReference: z.string().min(4).max(32),
  reason: z.string().max(255).optional(),
});

export type CreateAppointmentToolOutcome =
  | {
      status: 'CONFIRMED';
      appointment: AppointmentResponseDto;
    }
  | {
      status: 'CONFIRMATION_REQUIRED';
      message: string;
    }
  | {
      status: 'SLOT_CONFLICT';
      errorCode: string;
      message: string;
      alternativeSlots: AlternativeSlotSuggestion[];
      updatedProposal: PendingBookingProposal | null;
    };

@Injectable()
export class ChatToolExecutorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hybridRagService: HybridRagService,
    private readonly availabilityService: AvailabilityService,
    private readonly bookingService: BookingService,
  ) {}

  async executeSearchServiceGuides(rawParams: unknown): Promise<{
    matches: RagGuideChunkMatch[];
  }> {
    const parsed = searchServiceGuidesToolSchema.parse(rawParams);
    const matches = await this.hybridRagService.searchServiceGuides({
      query: parsed.query,
      vehiclePowertrain: parsed.vehiclePowertrain,
      topK: 3,
    });
    return { matches };
  }

  async executeCheckSlotAvailability(
    currentUser: JwtPayload,
    currentTurnNumber: number,
    rawParams: unknown,
  ): Promise<{
    dealershipId: string;
    dealershipCode: string;
    dealershipName: string;
    serviceTypeId: string;
    serviceCode: string;
    serviceName: string;
    durationMinutes: number;
    requiredSkill: string;
    date: string;
    availableSlots: AlternativeSlotSuggestion[];
    proposedSlot: AlternativeSlotSuggestion | null;
    pendingProposal: PendingBookingProposal | null;
  }> {
    const parsed = checkSlotAvailabilityToolSchema.parse(rawParams);

    const [dealership, serviceType] = await Promise.all([
      this.prisma.dealership.findUnique({
        where: { code: parsed.dealershipCode.trim().toUpperCase() },
      }),
      this.prisma.serviceType.findUnique({
        where: { code: parsed.serviceCode.trim().toUpperCase() },
      }),
    ]);

    if (!dealership || !dealership.isActive) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Dealership "${parsed.dealershipCode}" was not found.`,
      );
    }
    if (!serviceType || !serviceType.isActive) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Service package "${parsed.serviceCode}" was not found.`,
      );
    }

    let resolvedVehicle: {
      id: string;
      make: string;
      model: string;
      licensePlate: string;
      customerId: string;
    } | null = null;

    if (parsed.vehicleId) {
      resolvedVehicle = await this.prisma.vehicle.findUnique({
        where: { id: parsed.vehicleId },
        select: { id: true, make: true, model: true, licensePlate: true, customerId: true },
      });
      if (!resolvedVehicle || resolvedVehicle.customerId !== currentUser.sub) {
        throw new DomainException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_RESOURCE_OWNERSHIP',
          'Selected vehicle does not belong to the authenticated customer.',
        );
      }
    }

    const avail = await this.availabilityService.checkAvailability(
      {
        dealershipId: dealership.id,
        serviceTypeId: serviceType.id,
        date: parsed.date,
        vehicleId: resolvedVehicle?.id,
      },
      currentUser,
    );

    const slotsWithDate: AlternativeSlotSuggestion[] = avail.availableSlots.map((s) => ({
      ...s,
      date: parsed.date,
    }));

    // Choose preferredLocalTime if free, otherwise pick the nearest/first open slot
    let chosenSlot: AlternativeSlotSuggestion | null = null;
    if (slotsWithDate.length > 0) {
      if (parsed.preferredLocalTime) {
        chosenSlot =
          slotsWithDate.find((s) => s.localStartTime === parsed.preferredLocalTime) ??
          this.findNearestSlotByHHMM(slotsWithDate, parsed.preferredLocalTime);
      } else {
        chosenSlot = slotsWithDate[0];
      }
    }

    // If requested date had 0 slots, proactively scan next 3 open workdays for alternatives
    let finalSlots = slotsWithDate;
    if (finalSlots.length === 0) {
      finalSlots = await this.collectAlternativeSlotsAcrossDays(
        currentUser,
        dealership.id,
        serviceType.id,
        addDaysToDateString(parsed.date, 1),
        resolvedVehicle?.id,
        3,
      );
      chosenSlot = finalSlots[0] ?? null;
    }

    const pendingProposal: PendingBookingProposal | null =
      chosenSlot && resolvedVehicle
        ? {
            proposalTurn: currentTurnNumber,
            dealershipId: dealership.id,
            dealershipCode: dealership.code,
            dealershipName: dealership.name,
            vehicleId: resolvedVehicle.id,
            vehicleLabel: `${resolvedVehicle.make} ${resolvedVehicle.model} (${resolvedVehicle.licensePlate})`,
            serviceTypeId: serviceType.id,
            serviceCode: serviceType.code,
            serviceName: serviceType.name,
            durationMinutes: serviceType.durationMinutes,
            requiredSkill: serviceType.requiredSkill,
            date: chosenSlot.date,
            startTimeIso: chosenSlot.startTime,
            endTimeIso: chosenSlot.endTime,
            localStartTime: chosenSlot.localStartTime,
            localEndTime: chosenSlot.localEndTime,
          }
        : null;

    return {
      dealershipId: dealership.id,
      dealershipCode: dealership.code,
      dealershipName: dealership.name,
      serviceTypeId: serviceType.id,
      serviceCode: serviceType.code,
      serviceName: serviceType.name,
      durationMinutes: serviceType.durationMinutes,
      requiredSkill: serviceType.requiredSkill,
      date: parsed.date,
      availableSlots: finalSlots,
      proposedSlot: chosenSlot,
      pendingProposal,
    };
  }

  /**
   * Executes `createConfirmedAppointment` strictly behind the Server-Side Confirmation Gate:
   * - Requires an existing `pendingProposal` from an EARLIER turn (`currentTurnNumber > pendingProposal.proposalTurn`).
   * - If `BookingService` throws `409 Conflict`, automatically fetches 3 nearest alternative slots!
   */
  async executeCreateConfirmedAppointment(
    currentUser: JwtPayload,
    currentTurnNumber: number,
    activePendingProposal: PendingBookingProposal | null,
    rawParams: unknown,
  ): Promise<CreateAppointmentToolOutcome> {
    const parsed = createConfirmedAppointmentToolSchema.parse(rawParams);

    // SERVER-SIDE TWO-TURN CONFIRMATION GATE (AC5):
    if (
      !activePendingProposal ||
      currentTurnNumber <= activePendingProposal.proposalTurn
    ) {
      return {
        status: 'CONFIRMATION_REQUIRED',
        message:
          'Server-Side Confirmation Gate blocked booking: slot availability must be presented first and explicitly confirmed by the customer in a subsequent turn.',
      };
    }

    const [dealership, serviceType, vehicle] = await Promise.all([
      this.prisma.dealership.findUnique({
        where: { code: parsed.dealershipCode.trim().toUpperCase() },
      }),
      this.prisma.serviceType.findUnique({
        where: { code: parsed.serviceCode.trim().toUpperCase() },
      }),
      this.prisma.vehicle.findUnique({
        where: { id: parsed.vehicleId },
        select: { id: true, customerId: true, make: true, model: true, licensePlate: true },
      }),
    ]);

    if (!dealership || !serviceType || !vehicle) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        'Dealership, service package, or vehicle was not found.',
      );
    }

    if (vehicle.customerId !== currentUser.sub) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_RESOURCE_OWNERSHIP',
        'Cannot book an appointment for another customer’s vehicle.',
      );
    }

    // Verify key parameters align with the active proposal presented to the customer
    if (
      dealership.code !== activePendingProposal.dealershipCode ||
      serviceType.code !== activePendingProposal.serviceCode ||
      vehicle.id !== activePendingProposal.vehicleId
    ) {
      return {
        status: 'CONFIRMATION_REQUIRED',
        message:
          'Booking parameters differ from the active proposal. Please run checkSlotAvailability first and confirm with the customer.',
      };
    }

    try {
      const committed = await this.bookingService.createAppointment(currentUser, {
        dealershipId: dealership.id,
        vehicleId: vehicle.id,
        serviceTypeId: serviceType.id,
        startTime: parsed.startTimeIso,
        bookingChannel: BookingChannel.AI_CHAT,
        customerNotes: parsed.customerNotes,
      });

      return {
        status: 'CONFIRMED',
        appointment: committed,
      };
    } catch (error: unknown) {
      if (
        error instanceof DomainException &&
        error.getStatus() === HttpStatus.CONFLICT
      ) {
        const preferredHHMM = formatLocalTimeHHMM(
          new Date(parsed.startTimeIso),
          dealership.timezone,
        );
        const alternatives = await this.collectAlternativeSlotsAcrossDays(
          currentUser,
          dealership.id,
          serviceType.id,
          activePendingProposal.date,
          vehicle.id,
          3,
          preferredHHMM,
        );

        const nextSlot = alternatives[0] ?? null;
        const updatedProposal: PendingBookingProposal | null = nextSlot
          ? {
              ...activePendingProposal,
              proposalTurn: currentTurnNumber,
              date: nextSlot.date,
              startTimeIso: nextSlot.startTime,
              endTimeIso: nextSlot.endTime,
              localStartTime: nextSlot.localStartTime,
              localEndTime: nextSlot.localEndTime,
            }
          : null;

        return {
          status: 'SLOT_CONFLICT',
          errorCode: error.errorCode,
          message: error.message,
          alternativeSlots: alternatives,
          updatedProposal,
        };
      }
      throw error;
    }
  }

  async executeCancelMyAppointment(
    currentUser: JwtPayload,
    rawParams: unknown,
  ): Promise<AppointmentResponseDto> {
    const parsed = cancelMyAppointmentToolSchema.parse(rawParams);
    const normalizedRef = parsed.bookingReference.trim().toUpperCase();

    const appointment = await this.prisma.appointment.findUnique({
      where: { bookingReference: normalizedRef },
      select: { id: true, customerId: true },
    });

    if (!appointment) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Appointment "${normalizedRef}" was not found.`,
      );
    }

    if (appointment.customerId !== currentUser.sub) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_RESOURCE_OWNERSHIP',
        'You can only cancel your own appointments.',
      );
    }

    return this.bookingService.cancelAppointment(currentUser, appointment.id, {
      reason: parsed.reason ?? 'Cancelled via AI Assistant',
    });
  }

  private findNearestSlotByHHMM(
    slots: AlternativeSlotSuggestion[],
    preferredHHMM: string,
  ): AlternativeSlotSuggestion {
    const toMins = (hhmm: string): number => {
      const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
      return h * 60 + m;
    };
    const targetMins = toMins(preferredHHMM);
    return [...slots].sort(
      (a, b) =>
        Math.abs(toMins(a.localStartTime) - targetMins) -
        Math.abs(toMins(b.localStartTime) - targetMins),
    )[0];
  }

  private async collectAlternativeSlotsAcrossDays(
    currentUser: JwtPayload,
    dealershipId: string,
    serviceTypeId: string,
    startDateStr: string,
    vehicleId: string | undefined,
    limit: number,
    preferredHHMM?: string,
  ): Promise<AlternativeSlotSuggestion[]> {
    const collected: AlternativeSlotSuggestion[] = [];

    for (let dayOffset = 0; dayOffset < 5 && collected.length < limit; dayOffset += 1) {
      const candidateDate = addDaysToDateString(startDateStr, dayOffset);
      if (getIsoWeekday(candidateDate) === 7) {
        continue;
      }
      try {
        const res = await this.availabilityService.checkAvailability(
          {
            dealershipId,
            serviceTypeId,
            date: candidateDate,
            vehicleId,
          },
          currentUser,
        );

        let daySlots: AlternativeSlotSuggestion[] = res.availableSlots.map((s) => ({
          ...s,
          date: candidateDate,
        }));

        if (preferredHHMM && dayOffset === 0 && daySlots.length > 0) {
          const toMins = (hhmm: string): number => {
            const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
            return h * 60 + m;
          };
          const target = toMins(preferredHHMM);
          daySlots = daySlots.sort(
            (a, b) =>
              Math.abs(toMins(a.localStartTime) - target) -
              Math.abs(toMins(b.localStartTime) - target),
          );
        }

        for (const slot of daySlots) {
          collected.push(slot);
          if (collected.length >= limit) break;
        }
      } catch {
        // Ignore dates outside horizon
      }
    }

    return collected.slice(0, limit);
  }
}
