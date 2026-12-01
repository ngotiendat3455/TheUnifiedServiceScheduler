import { Injectable } from '@nestjs/common';
import { PowertrainType } from '@prisma/client';
import { addDaysToDateString, getIsoWeekday } from '../../common/time/timezone.util';
import { PrismaService } from '../../database/prisma.service';
import { DEALERSHIP_CODES } from '../../database/seed-constants';
import {
  AlternativeSlotSuggestion,
  ChatGuidedAction,
  ChatOrchestratorOutput,
  ChatRollingState,
  ChatToolTraceEntry,
  ChatTurnExecutionContext,
  CustomerVehicleProfileItem,
  GuidedMenuOption,
  ProposalGroundingCard,
} from '../interfaces/chat.interfaces';
import { ChatToolExecutorService } from '../tools/chat-tool-executor.service';

@Injectable()
export class ChatGuidedActionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly toolExecutor: ChatToolExecutorService,
  ) {}

  /**
   * Builds a powertrain-compatible Guided Service Menu card directly from PostgreSQL
   * `service_types` + `service_guidelines` so customers can pick their package in 1 click
   * whenever their message is vague or they ask for a step-by-step menu.
   */
  async buildGuidedServiceMenuCard(params: {
    vehicle?: CustomerVehicleProfileItem;
    dealershipCode: string;
    dealershipName?: string;
    title?: string;
  }): Promise<ProposalGroundingCard> {
    const powertrain: PowertrainType | undefined = params.vehicle?.powertrain;

    const services = await this.prisma.serviceType.findMany({
      where: {
        isActive: true,
        ...(powertrain ? { compatiblePowertrains: { has: powertrain } } : {}),
      },
      orderBy: { durationMinutes: 'asc' },
      select: {
        code: true,
        name: true,
        description: true,
        durationMinutes: true,
        requiredSkill: true,
      },
    });

    const guidedOptions: GuidedMenuOption[] = services.map((svc) => ({
      optionType: 'SERVICE',
      code: svc.code,
      label: svc.name,
      description: svc.description ?? undefined,
      durationMinutes: svc.durationMinutes,
      requiredSkill: svc.requiredSkill,
    }));

    return {
      cardType: 'GUIDED_MENU',
      dealershipCode: params.dealershipCode,
      dealershipName: params.dealershipName,
      vehicleId: params.vehicle?.id,
      vehicleLabel: params.vehicle
        ? `${params.vehicle.make} ${params.vehicle.model} (${params.vehicle.licensePlate})`
        : undefined,
      guidedTitle:
        params.title ??
        (params.vehicle
          ? `Chọn gói dịch vụ phù hợp cho ${params.vehicle.make} ${params.vehicle.model} (${params.vehicle.powertrain})`
          : 'Chọn gói dịch vụ bạn cần để kiểm tra khung giờ trống'),
      guidedOptions,
    };
  }

  /**
   * Executes a structured button action (`SELECT_SERVICE`, `SWITCH_DATE`, `SWITCH_DEALERSHIP`, `CONFIRM_SLOT`)
   * deterministically via `ChatToolExecutorService` in BOTH `MOCK` and `BEDROCK_LIVE` modes:
   * - Eliminates free-text ambiguity and saves $0 LLM tokens on button clicks.
   * - Strictly preserves the Server-Side Two-Turn Confirmation Gate & F3 ACID booking locks.
   */
  async executeGuidedAction(
    ctx: ChatTurnExecutionContext,
    action: ChatGuidedAction,
    providerMode: 'MOCK' | 'BEDROCK_LIVE',
  ): Promise<ChatOrchestratorOutput> {
    const trace: ChatToolTraceEntry[] = [];
    const rollingState: ChatRollingState = { ...ctx.rollingState };
    const resolvedVehicle = this.resolveVehicle(ctx, action.vehicleId);
    if (resolvedVehicle) {
      rollingState.vehicleId = resolvedVehicle.id;
    }

    // 1. CONFIRM_SLOT -> Execute Two-Turn Confirmation Gate + F3 ACID Booking
    if (action.type === 'CONFIRM_SLOT') {
      const proposal = ctx.pendingProposal;
      const dealershipCode =
        action.dealershipCode ??
        proposal?.dealershipCode ??
        rollingState.dealershipCode ??
        ctx.preferredDealershipCode;
      const serviceCode = action.serviceCode ?? proposal?.serviceCode ?? rollingState.serviceCode;
      const vehicleId = action.vehicleId ?? proposal?.vehicleId ?? resolvedVehicle?.id;
      const startTimeIso = action.startTimeIso ?? proposal?.startTimeIso;

      if (!dealershipCode || !serviceCode || !vehicleId || !startTimeIso) {
        const dealership = ctx.dealerships.find((d) => d.code === dealershipCode);
        const menuCard = await this.buildGuidedServiceMenuCard({
          vehicle: resolvedVehicle,
          dealershipCode,
          dealershipName: dealership?.name,
        });
        return {
          reply:
            'Phiên hiện chưa có đề xuất khung giờ đang chờ xác nhận. Bạn vui lòng chọn gói dịch vụ bên dưới để xem giờ trống trước khi chốt nhé!',
          citations: [],
          groundingCard: menuCard,
          confirmedAppointment: null,
          cancelledAppointment: null,
          alternativeSlots: [],
          updatedRollingState: rollingState,
          updatedPendingProposal: null,
          trace,
          telemetry: {
            providerMode,
            inputTokens: 0,
            outputTokens: 0,
            cacheWriteInputTokens: 0,
            cacheReadInputTokens: 0,
            guardrailAction: 'NONE',
          },
        };
      }

      const toolInput = {
        dealershipCode,
        vehicleId,
        serviceCode,
        startTimeIso,
        customerNotes: ctx.rawUserMessage,
      };

      const t0 = Date.now();
      const outcome = await this.toolExecutor.executeCreateConfirmedAppointment(
        ctx.currentUser,
        ctx.currentTurnNumber,
        proposal,
        toolInput,
      );
      trace.push({
        step: trace.length + 1,
        toolName: 'createConfirmedAppointment',
        input: toolInput,
        outcome: outcome.status,
        durationMs: Date.now() - t0,
      });

      if (outcome.status === 'CONFIRMED') {
        const appt = outcome.appointment;
        const confirmedCard: ProposalGroundingCard = {
          cardType: 'CONFIRMED_BOOKING',
          dealershipCode: appt.dealership.code,
          dealershipName: appt.dealership.name,
          vehicleId: appt.vehicle.id,
          vehicleLabel: `${appt.vehicle.make} ${appt.vehicle.model} (${appt.vehicle.licensePlate})`,
          serviceCode: appt.serviceType.code,
          serviceName: appt.serviceType.name,
          durationMinutes: appt.serviceType.durationMinutes,
          requiredSkill: appt.serviceType.requiredSkill,
          date: proposal?.date,
          localStartTime: proposal?.localStartTime,
          localEndTime: proposal?.localEndTime,
          startTimeIso: appt.startTime,
          bookingReference: appt.bookingReference,
          bayName: appt.serviceBay.name,
          technicianFullName: appt.technician.fullName,
        };

        return {
          reply: `Đã đặt lịch thành công! Mã đặt lịch của bạn là **#${appt.bookingReference}** tại **${appt.dealership.name}** (${appt.serviceBay.name} • KTV ${appt.technician.fullName}). Email xác nhận đã được gửi tự động.`,
          citations: [],
          groundingCard: confirmedCard,
          confirmedAppointment: appt,
          cancelledAppointment: null,
          alternativeSlots: [],
          updatedRollingState: rollingState,
          updatedPendingProposal: null,
          trace,
          telemetry: {
            providerMode,
            inputTokens: 0,
            outputTokens: 0,
            cacheWriteInputTokens: 0,
            cacheReadInputTokens: 0,
            guardrailAction: 'NONE',
          },
        };
      }

      if (outcome.status === 'CONFIRMATION_REQUIRED') {
        return {
          reply:
            'Cổng xác nhận 2 lượt yêu cầu kiểm tra lại khung giờ trống trước khi khóa lịch chính thức. Bạn vui lòng chọn lại khung giờ bên dưới.',
          citations: [],
          groundingCard: null,
          confirmedAppointment: null,
          cancelledAppointment: null,
          alternativeSlots: [],
          updatedRollingState: rollingState,
          updatedPendingProposal: proposal,
          trace,
          telemetry: {
            providerMode,
            inputTokens: 0,
            outputTokens: 0,
            cacheWriteInputTokens: 0,
            cacheReadInputTokens: 0,
            guardrailAction: 'NONE',
          },
        };
      }

      // SLOT_CONFLICT -> show 3 nearest alternatives as clickable buttons
      const altListText =
        outcome.alternativeSlots.length > 0
          ? outcome.alternativeSlots
              .map((s) => `${s.date} (${s.localStartTime}–${s.localEndTime})`)
              .join(', ')
          : 'Hiện chưa còn khung giờ trống lân cận.';

      const conflictCard: ProposalGroundingCard = {
        cardType: 'CONFLICT_ALTERNATIVES',
        dealershipCode: proposal?.dealershipCode ?? dealershipCode,
        dealershipName: proposal?.dealershipName,
        vehicleId,
        vehicleLabel: proposal?.vehicleLabel,
        serviceCode,
        serviceName: proposal?.serviceName,
        durationMinutes: proposal?.durationMinutes,
        requiredSkill: proposal?.requiredSkill,
        date: outcome.updatedProposal?.date ?? proposal?.date,
        localStartTime: outcome.updatedProposal?.localStartTime,
        localEndTime: outcome.updatedProposal?.localEndTime,
        startTimeIso: outcome.updatedProposal?.startTimeIso,
        alternativeSlots: outcome.alternativeSlots,
      };

      return {
        reply: `Rất tiếc, khung giờ bạn vừa chọn đã kín chỗ ngay trước đó (${outcome.errorCode}). Xưởng gợi ý các khung giờ trống gần nhất: **${altListText}**. Hãy bấm chọn 1 khung giờ bên dưới để chốt ngay nhé!`,
        citations: [],
        groundingCard: conflictCard,
        confirmedAppointment: null,
        cancelledAppointment: null,
        alternativeSlots: outcome.alternativeSlots,
        updatedRollingState: rollingState,
        updatedPendingProposal: outcome.updatedProposal,
        trace,
        telemetry: {
          providerMode,
          inputTokens: 0,
          outputTokens: 0,
          cacheWriteInputTokens: 0,
          cacheReadInputTokens: 0,
          guardrailAction: 'NONE',
        },
      };
    }

    // 2. SELECT_SERVICE | SWITCH_DATE | SWITCH_DEALERSHIP -> Check real-time slot availability
    const dealershipCode =
      action.dealershipCode ??
      rollingState.dealershipCode ??
      ctx.preferredDealershipCode ??
      DEALERSHIP_CODES.HCM_Q7;
    const serviceCode = action.serviceCode ?? rollingState.serviceCode;

    if (!serviceCode) {
      const dealership = ctx.dealerships.find((d) => d.code === dealershipCode);
      const menuCard = await this.buildGuidedServiceMenuCard({
        vehicle: resolvedVehicle,
        dealershipCode,
        dealershipName: dealership?.name,
      });
      return {
        reply: 'Bạn vui lòng chọn gói dịch vụ bên dưới để hệ thống kiểm tra khung giờ trống ngay nhé.',
        citations: [],
        groundingCard: menuCard,
        confirmedAppointment: null,
        cancelledAppointment: null,
        alternativeSlots: [],
        updatedRollingState: rollingState,
        updatedPendingProposal: ctx.pendingProposal,
        trace,
        telemetry: {
          providerMode,
          inputTokens: 0,
          outputTokens: 0,
          cacheWriteInputTokens: 0,
          cacheReadInputTokens: 0,
          guardrailAction: 'NONE',
        },
      };
    }

    const targetDate =
      action.date ?? rollingState.targetDate ?? this.pickNearestOpenWorkday(ctx.todayLocalDate);
    const preferredLocalTime = rollingState.preferredLocalTime ?? '09:00';

    rollingState.dealershipCode = dealershipCode;
    rollingState.serviceCode = serviceCode;
    rollingState.targetDate = targetDate;
    rollingState.preferredLocalTime = preferredLocalTime;

    const availInput = {
      dealershipCode,
      serviceCode,
      date: targetDate,
      vehicleId: resolvedVehicle?.id,
      preferredLocalTime,
    };

    const tAvail = Date.now();
    const availResult = await this.toolExecutor.executeCheckSlotAvailability(
      ctx.currentUser,
      ctx.currentTurnNumber,
      availInput,
    );
    trace.push({
      step: trace.length + 1,
      toolName: 'checkSlotAvailability',
      input: availInput,
      outcome: `SLOTS:${availResult.availableSlots.length}`,
      durationMs: Date.now() - tAvail,
    });

    if (!resolvedVehicle) {
      return {
        reply: `Hiện có **${availResult.availableSlots.length} khung giờ trống** gói **${availResult.serviceName}** tại **${availResult.dealershipName}** ngày **${availResult.date}**, nhưng tài khoản hiện tại **chưa có xe cá nhân nào**. Hãy chuyển sang persona Khách hàng (**Minh Nguyen**) ở thanh trên cùng để chọn xe và chốt lịch hẹn nhé!`,
        citations: [],
        groundingCard: {
          cardType: 'OUT_OF_SCOPE_NOTICE',
          serviceName:
            'Tài khoản hiện tại chưa có xe cá nhân để gắn lịch hẹn (chuyển sang Customer persona để đặt lịch).',
        },
        confirmedAppointment: null,
        cancelledAppointment: null,
        alternativeSlots: availResult.availableSlots.slice(0, 8),
        updatedRollingState: rollingState,
        updatedPendingProposal: null,
        trace,
        telemetry: {
          providerMode,
          inputTokens: 0,
          outputTokens: 0,
          cacheWriteInputTokens: 0,
          cacheReadInputTokens: 0,
          guardrailAction: 'NONE',
        },
      };
    }

    const chosen: AlternativeSlotSuggestion | null = availResult.proposedSlot;
    const groundingCard: ProposalGroundingCard | null = chosen
      ? {
          cardType: 'AWAITING_CONFIRMATION',
          dealershipCode: availResult.dealershipCode,
          dealershipName: availResult.dealershipName,
          vehicleId: resolvedVehicle?.id,
          vehicleLabel: resolvedVehicle
            ? `${resolvedVehicle.make} ${resolvedVehicle.model} (${resolvedVehicle.licensePlate})`
            : undefined,
          serviceCode: availResult.serviceCode,
          serviceName: availResult.serviceName,
          durationMinutes: availResult.durationMinutes,
          requiredSkill: availResult.requiredSkill,
          date: chosen.date,
          localStartTime: chosen.localStartTime,
          localEndTime: chosen.localEndTime,
          startTimeIso: chosen.startTime,
          alternativeSlots: availResult.availableSlots.slice(0, 8),
        }
      : await this.buildGuidedServiceMenuCard({
          vehicle: resolvedVehicle,
          dealershipCode: availResult.dealershipCode,
          dealershipName: availResult.dealershipName,
          title: `Ngày ${targetDate} đã kín lịch cho ${availResult.serviceName} — chọn gói hoặc đổi ngày/chi nhánh`,
        });

    const reply = chosen
      ? `Đã cập nhật lịch trống gói **${availResult.serviceName}** (${availResult.durationMinutes} phút • kỹ năng \`${availResult.requiredSkill}\`) tại **${availResult.dealershipName}** ngày **${chosen.date}**. Hiện còn **${availResult.availableSlots.length} khung giờ trống** — bạn hãy bấm chọn khung giờ mong muốn ngay bên dưới để khóa chỗ nhé!`
      : `Ngày **${targetDate}** tại **${availResult.dealershipName}** hiện đã kín lịch cho gói **${availResult.serviceName}**. Bạn có thể đổi sang ngày hoặc chi nhánh khác nhé!`;

    return {
      reply,
      citations: [],
      groundingCard,
      confirmedAppointment: null,
      cancelledAppointment: null,
      alternativeSlots: availResult.availableSlots.slice(0, 8),
      updatedRollingState: rollingState,
      updatedPendingProposal: availResult.pendingProposal,
      trace,
      telemetry: {
        providerMode,
        inputTokens: 0,
        outputTokens: 0,
        cacheWriteInputTokens: 0,
        cacheReadInputTokens: 0,
        guardrailAction: 'NONE',
      },
    };
  }

  private resolveVehicle(
    ctx: ChatTurnExecutionContext,
    explicitVehicleId?: string,
  ): CustomerVehicleProfileItem | undefined {
    const targetId = explicitVehicleId ?? ctx.selectedVehicleId ?? ctx.rollingState.vehicleId;
    if (targetId) {
      const found = ctx.customerVehicles.find((v) => v.id === targetId);
      if (found) return found;
    }
    return ctx.customerVehicles[0];
  }

  private pickNearestOpenWorkday(todayLocal: string): string {
    for (let offset = 1; offset <= 7; offset += 1) {
      const candidate = addDaysToDateString(todayLocal, offset);
      if (getIsoWeekday(candidate) !== 7) {
        return candidate;
      }
    }
    return addDaysToDateString(todayLocal, 1);
  }
}
