import { Injectable } from '@nestjs/common';
import { PowertrainType } from '@prisma/client';
import {
  addDaysToDateString,
  getIsoWeekday,
  localDateTimeToUtc,
} from '../../common/time/timezone.util';
import { DEALERSHIP_CODES } from '../../database/seed-constants';
import {
  AlternativeSlotSuggestion,
  ChatOrchestratorOutput,
  ChatOrchestratorPort,
  ChatRollingState,
  ChatToolTraceEntry,
  ChatTurnExecutionContext,
  CustomerVehicleProfileItem,
  ProposalGroundingCard,
} from '../interfaces/chat.interfaces';
import { ChatGuidedActionService } from '../guided/chat-guided-action.service';
import { ChatToolExecutorService } from '../tools/chat-tool-executor.service';

const CONFIRMATION_INTENT_REGEX =
  /\b(ok|okay|đồng\s*ý|xác\s*nhận|chốt|đặt\s*luôn|book\s*it|yes|confirm)\b/iu;

const CANCEL_INTENT_REGEX = /\b(hủy|huỷ|cancel)\b/iu;
const BOOKING_REF_EXTRACT_REGEX = /\b(KLP-\d{8}-[A-Z0-9]{4,10})\b/iu;

const GENERIC_GUIDED_MENU_REGEX =
  /^\s*(xin\s*chào|chào(\s+em|\s+bạn|\s+xưởng)?|hello|hi|menu|xem\s+menu(\s+dịch\s+vụ)?|menu\s+dịch\s+vụ|tư\s+vấn(\s+giúp\s+(anh|chị|tôi|mình))?|muốn\s+đặt\s+lịch|đặt\s+lịch(\s+bảo\s+dưỡng)?|hỗ\s+trợ|xe\s+(bị\s+lạ|chạy\s+bị\s+rung|rung\s+tay\s+lái|có\s+vấn\s+đề))\s*[!?.]*\s*$/iu;

@Injectable()
export class MockChatOrchestrator implements ChatOrchestratorPort {
  constructor(
    private readonly toolExecutor: ChatToolExecutorService,
    private readonly guidedActionService: ChatGuidedActionService,
  ) {}

  async processTurn(ctx: ChatTurnExecutionContext): Promise<ChatOrchestratorOutput> {
    const trace: ChatToolTraceEntry[] = [];
    const rollingState: ChatRollingState = { ...ctx.rollingState };
    const message = ctx.rawUserMessage;

    // 1. Check Cancellation Intent (`cancelMyAppointment`)
    const cancelRefMatch = BOOKING_REF_EXTRACT_REGEX.exec(message);
    if (CANCEL_INTENT_REGEX.test(message) && cancelRefMatch) {
      const bookingReference = cancelRefMatch[1].toUpperCase();
      const t0 = Date.now();
      const cancelled = await this.toolExecutor.executeCancelMyAppointment(
        ctx.currentUser,
        {
          bookingReference,
          reason: 'Khách yêu cầu hủy qua Trợ lý AI',
        },
      );
      trace.push({
        step: trace.length + 1,
        toolName: 'cancelMyAppointment',
        input: { bookingReference },
        outcome: `CANCELLED:${cancelled.bookingReference}`,
        durationMs: Date.now() - t0,
      });

      return {
        reply: `Đã hủy thành công lịch hẹn #${cancelled.bookingReference} cho xe ${cancelled.vehicle.make} ${cancelled.vehicle.model}. Khoang ${cancelled.serviceBay.name} và kỹ thuật viên đã được giải phóng.`,
        citations: [],
        groundingCard: null,
        confirmedAppointment: null,
        cancelledAppointment: cancelled,
        alternativeSlots: [],
        updatedRollingState: rollingState,
        updatedPendingProposal: null,
        trace,
        telemetry: {
          providerMode: 'MOCK',
          inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
          outputTokens: 64,
          cacheWriteInputTokens: 0,
          cacheReadInputTokens: 0,
          guardrailAction: 'NONE',
        },
      };
    }

    // 2. Check Confirmation Intent on an Active Proposal (`createConfirmedAppointment`)
    if (ctx.pendingProposal && CONFIRMATION_INTENT_REGEX.test(message)) {
      const explicitTime = this.extractPreferredLocalTime(message);
      const explicitIsoDate = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(message)?.[1];
      let chosenStartIso = ctx.pendingProposal.startTimeIso;

      if (
        (explicitTime && explicitTime !== ctx.pendingProposal.localStartTime) ||
        (explicitIsoDate && explicitIsoDate !== ctx.pendingProposal.date)
      ) {
        const dealership = ctx.dealerships.find(
          (d) => d.code === ctx.pendingProposal!.dealershipCode,
        );
        const tz = dealership?.timezone ?? 'Asia/Ho_Chi_Minh';
        const targetDate = explicitIsoDate ?? ctx.pendingProposal.date;
        const targetTime = explicitTime ?? ctx.pendingProposal.localStartTime;
        chosenStartIso = localDateTimeToUtc(
          targetDate,
          `${targetTime}:00`,
          tz,
        ).toISOString();
      }

      const toolInput = {
        dealershipCode: ctx.pendingProposal.dealershipCode,
        vehicleId: ctx.pendingProposal.vehicleId,
        serviceCode: ctx.pendingProposal.serviceCode,
        startTimeIso: chosenStartIso,
        customerNotes: message,
      };

      const t0 = Date.now();
      const outcome = await this.toolExecutor.executeCreateConfirmedAppointment(
        ctx.currentUser,
        ctx.currentTurnNumber,
        ctx.pendingProposal,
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
        const card: ProposalGroundingCard = {
          cardType: 'CONFIRMED_BOOKING',
          dealershipCode: appt.dealership.code,
          dealershipName: appt.dealership.name,
          vehicleId: appt.vehicle.id,
          vehicleLabel: `${appt.vehicle.make} ${appt.vehicle.model} (${appt.vehicle.licensePlate})`,
          serviceCode: appt.serviceType.code,
          serviceName: appt.serviceType.name,
          durationMinutes: appt.serviceType.durationMinutes,
          requiredSkill: appt.serviceType.requiredSkill,
          date: ctx.pendingProposal.date,
          startTimeIso: appt.startTime,
          bookingReference: appt.bookingReference,
          bayName: appt.serviceBay.name,
          technicianFullName: appt.technician.fullName,
        };

        return {
          reply: `Đã chốt lịch hẹn thành công! Mã đặt lịch của bạn là **${appt.bookingReference}** tại **${appt.dealership.name}** (${appt.serviceBay.name} • Kỹ thuật viên: **${appt.technician.fullName}**). Lễ tân sẽ gọi xác nhận trước giờ hẹn 60 phút.`,
          citations: [],
          groundingCard: card,
          confirmedAppointment: appt,
          cancelledAppointment: null,
          alternativeSlots: [],
          updatedRollingState: rollingState,
          updatedPendingProposal: null,
          trace,
          telemetry: {
            providerMode: 'MOCK',
            inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
            outputTokens: 85,
            cacheWriteInputTokens: 0,
            cacheReadInputTokens: 1450,
            guardrailAction: 'NONE',
          },
        };
      }

      if (outcome.status === 'CONFIRMATION_REQUIRED') {
        return {
          reply:
            'Để đảm bảo chính xác, vui lòng kiểm tra lại thông tin gói dịch vụ và khung giờ đề xuất rồi gửi tin nhắn xác nhận ở lượt kế tiếp để hệ thống khóa chỗ.',
          citations: [],
          groundingCard: null,
          confirmedAppointment: null,
          cancelledAppointment: null,
          alternativeSlots: [],
          updatedRollingState: rollingState,
          updatedPendingProposal: ctx.pendingProposal,
          trace,
          telemetry: {
            providerMode: 'MOCK',
            inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
            outputTokens: 52,
            cacheWriteInputTokens: 0,
            cacheReadInputTokens: 1450,
            guardrailAction: 'NONE',
          },
        };
      }

      // SLOT_CONFLICT -> offer 3 nearest alternatives
      const altListText =
        outcome.alternativeSlots.length > 0
          ? outcome.alternativeSlots
              .map((s) => `${s.date} (${s.localStartTime}–${s.localEndTime})`)
              .join(', ')
          : 'Hiện chưa còn khung giờ trống lân cận.';

      const conflictCard: ProposalGroundingCard = {
        cardType: 'CONFLICT_ALTERNATIVES',
        dealershipCode: ctx.pendingProposal.dealershipCode,
        dealershipName: ctx.pendingProposal.dealershipName,
        vehicleId: ctx.pendingProposal.vehicleId,
        vehicleLabel: ctx.pendingProposal.vehicleLabel,
        serviceCode: ctx.pendingProposal.serviceCode,
        serviceName: ctx.pendingProposal.serviceName,
        durationMinutes: ctx.pendingProposal.durationMinutes,
        requiredSkill: ctx.pendingProposal.requiredSkill,
        date: outcome.updatedProposal?.date ?? ctx.pendingProposal.date,
        localStartTime: outcome.updatedProposal?.localStartTime,
        localEndTime: outcome.updatedProposal?.localEndTime,
        startTimeIso: outcome.updatedProposal?.startTimeIso,
        alternativeSlots: outcome.alternativeSlots,
      };

      return {
        reply: `Rất tiếc, khung giờ bạn vừa chọn đã kín chỗ ngay trước đó (${outcome.errorCode}). Xưởng gợi ý các khung giờ trống gần nhất: **${altListText}**. Bạn có muốn xác nhận chốt khung giờ đầu tiên không?`,
        citations: [],
        groundingCard: conflictCard,
        confirmedAppointment: null,
        cancelledAppointment: null,
        alternativeSlots: outcome.alternativeSlots,
        updatedRollingState: rollingState,
        updatedPendingProposal: outcome.updatedProposal,
        trace,
        telemetry: {
          providerMode: 'MOCK',
          inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
          outputTokens: 96,
          cacheWriteInputTokens: 0,
          cacheReadInputTokens: 1450,
          guardrailAction: 'NONE',
        },
      };
    }

    // 3. Consultation & Availability Flow
    const resolvedVehicle = this.resolveTargetVehicle(ctx, message);
    if (resolvedVehicle) {
      rollingState.vehicleId = resolvedVehicle.id;
    }

    // 3.0. Generic / Ambiguous Query -> Return Interactive Guided Service Menu (filtered by powertrain)
    if (GENERIC_GUIDED_MENU_REGEX.test(message)) {
      const dealershipCode = this.resolveDealershipCode(ctx, message);
      const dealership = ctx.dealerships.find((d) => d.code === dealershipCode);
      const menuCard = await this.guidedActionService.buildGuidedServiceMenuCard({
        vehicle: resolvedVehicle,
        dealershipCode,
        dealershipName: dealership?.name,
      });

      return {
        reply: resolvedVehicle
          ? `Xin chào! Để tiết kiệm thời gian, bạn có thể **chọn nhanh 1 gói dịch vụ phù hợp cho xe ${resolvedVehicle.make} ${resolvedVehicle.model} (${resolvedVehicle.powertrain})** ngay bên dưới, hoặc mô tả thêm triệu chứng cụ thể để mình tra sổ tay kỹ thuật nhé.`
          : 'Xin chào! Bạn có thể chọn nhanh 1 gói dịch vụ bên dưới để kiểm tra lịch trống ngay, hoặc mô tả triệu chứng xe để mình tư vấn gói phù hợp nhé.',
        citations: [],
        groundingCard: menuCard,
        confirmedAppointment: null,
        cancelledAppointment: null,
        alternativeSlots: [],
        updatedRollingState: rollingState,
        updatedPendingProposal: ctx.pendingProposal,
        trace,
        telemetry: {
          providerMode: 'MOCK',
          inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
          outputTokens: 64,
          cacheWriteInputTokens: 0,
          cacheReadInputTokens: 0,
          guardrailAction: 'NONE',
        },
      };
    }

    // Step 3A — Hybrid RAG (`searchServiceGuides`)

    const ragInput: { query: string; vehiclePowertrain?: PowertrainType } = {
      query: message,
      ...(resolvedVehicle ? { vehiclePowertrain: resolvedVehicle.powertrain } : {}),
    };

    const tRag = Date.now();
    const { matches } = await this.toolExecutor.executeSearchServiceGuides(ragInput);
    trace.push({
      step: trace.length + 1,
      toolName: 'searchServiceGuides',
      input: ragInput,
      outcome: matches.map((m) => `${m.guideId}(${m.hybridScore})`).join(',') || 'NO_MATCH',
      durationMs: Date.now() - tRag,
    });

    const topMatch = matches[0];
    const citations = topMatch ? [topMatch.guideId] : [];

    // Out-of-Scope or Workshop Policy (`isBookableOnline === false` or no serviceCode)
    if (!topMatch || !topMatch.isBookableOnline || !topMatch.recommendedServiceCode) {
      const policyTitle = topMatch?.title ?? 'Quy định Dịch vụ Xưởng';
      const guideBadge = topMatch ? `[${topMatch.guideId}] ` : '';
      const cleanBody = topMatch
        ? topMatch.chunkText
            .replace(/^\[Guide:[^\n]+\n/, '')
            .replace(/^##\s+[^\n]+\n/, '')
            .trim()
        : 'Vui lòng mô tả rõ hơn triệu chứng xe hoặc liên hệ trực tiếp Cố vấn dịch vụ tại xưởng.';

      const policyCard: ProposalGroundingCard | null = topMatch
        ? {
            cardType: 'OUT_OF_SCOPE_NOTICE',
            serviceName: policyTitle,
          }
        : null;

      return {
        reply: `${guideBadge}**${policyTitle}**: ${cleanBody}`,
        citations,
        groundingCard: policyCard,
        confirmedAppointment: null,
        cancelledAppointment: null,
        alternativeSlots: [],
        updatedRollingState: rollingState,
        updatedPendingProposal: ctx.pendingProposal,
        trace,
        telemetry: {
          providerMode: 'MOCK',
          inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
          outputTokens: 110,
          cacheWriteInputTokens: 1520,
          cacheReadInputTokens: 0,
          guardrailAction: 'NONE',
        },
      };
    }

    // 4. Bookable Service Matched -> Step 3B: Check Real-Time Slot Availability
    const explicitServiceCode =
      rollingState.serviceCode &&
      message.toUpperCase().includes(rollingState.serviceCode.toUpperCase())
        ? rollingState.serviceCode
        : topMatch.recommendedServiceCode;
    const dealershipCode = this.resolveDealershipCode(ctx, message);
    const targetDate = this.resolveTargetDate(ctx.todayLocalDate, message, rollingState.targetDate);
    const preferredLocalTime =
      this.extractPreferredLocalTime(message) ?? rollingState.preferredLocalTime ?? '09:00';

    rollingState.dealershipCode = dealershipCode;
    rollingState.serviceCode = explicitServiceCode;
    rollingState.targetDate = targetDate;
    rollingState.preferredLocalTime = preferredLocalTime;

    const availInput = {
      dealershipCode,
      serviceCode: explicitServiceCode,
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
      : null;

    const reply = chosen
      ? `Theo sổ tay kỹ thuật **[${topMatch.guideId}]**, xưởng khuyến nghị gói **${availResult.serviceName}** (${availResult.durationMinutes} phút • yêu cầu kỹ năng \`${availResult.requiredSkill}\`). Tại **${availResult.dealershipName}** ngày **${chosen.date}**, khung giờ **${chosen.localStartTime}–${chosen.localEndTime}** hiện đang còn trống. Bạn vui lòng xác nhận hoặc chọn khung giờ khác bên dưới để khóa chỗ nhé!`
      : `Theo **[${topMatch.guideId}]**, xe phù hợp gói **${availResult.serviceName}** (${availResult.durationMinutes} phút), nhưng hiện tại ngày **${targetDate}** tại **${availResult.dealershipName}** đã kín lịch. Bạn muốn kiểm tra sang ngày khác hoặc chi nhánh khác không?`;

    return {
      reply,
      citations,
      groundingCard,
      confirmedAppointment: null,
      cancelledAppointment: null,
      alternativeSlots: availResult.availableSlots.slice(0, 8),
      updatedRollingState: rollingState,
      updatedPendingProposal: availResult.pendingProposal,
      trace,
      telemetry: {
        providerMode: 'MOCK',
        inputTokens: Math.ceil(ctx.wrappedXmlUserMessage.length / 4),
        outputTokens: 128,
        cacheWriteInputTokens: 1520,
        cacheReadInputTokens: 1520,
        guardrailAction: 'NONE',
      },
    };
  }

  private resolveTargetVehicle(
    ctx: ChatTurnExecutionContext,
    message: string,
  ): CustomerVehicleProfileItem | undefined {
    if (ctx.selectedVehicleId) {
      const explicit = ctx.customerVehicles.find((v) => v.id === ctx.selectedVehicleId);
      if (explicit) return explicit;
    }

    const lower = message.toLowerCase();
    for (const v of ctx.customerVehicles) {
      if (
        lower.includes(v.model.toLowerCase()) ||
        lower.includes(v.make.toLowerCase()) ||
        lower.includes(v.licensePlate.toLowerCase())
      ) {
        return v;
      }
    }

    if (/\b(xe\s*điện|ev|pin\s*cao\s*áp|sạc\s*pin)\b/iu.test(lower)) {
      const evVeh = ctx.customerVehicles.find(
        (v) => v.powertrain === PowertrainType.EV || v.powertrain === PowertrainType.HYBRID,
      );
      if (evVeh) return evVeh;
    }

    if (ctx.rollingState.vehicleId) {
      const fromRolling = ctx.customerVehicles.find((v) => v.id === ctx.rollingState.vehicleId);
      if (fromRolling) return fromRolling;
    }

    return ctx.customerVehicles[0];
  }

  private resolveDealershipCode(ctx: ChatTurnExecutionContext, message: string): string {
    const lower = message.toLowerCase();
    if (/\b(quận\s*1|q1|hcm_q1)\b/iu.test(lower)) {
      return DEALERSHIP_CODES.HCM_Q1;
    }
    if (/\b(quận\s*7|q7|hcm_q7)\b/iu.test(lower)) {
      return DEALERSHIP_CODES.HCM_Q7;
    }
    return ctx.rollingState.dealershipCode ?? ctx.preferredDealershipCode ?? DEALERSHIP_CODES.HCM_Q7;
  }

  private resolveTargetDate(
    todayLocal: string,
    message: string,
    fallbackDate?: string,
  ): string {
    const isoMatch = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(message);
    if (isoMatch) {
      return isoMatch[1];
    }

    if (/\b(ngày\s*mai|sáng\s*mai|chiều\s*mai)\b/iu.test(message)) {
      const tomorrow = addDaysToDateString(todayLocal, 1);
      return getIsoWeekday(tomorrow) === 7 ? addDaysToDateString(tomorrow, 1) : tomorrow;
    }

    const weekdayMap: ReadonlyArray<{ pattern: RegExp; isoDay: number }> = [
      { pattern: /\bthứ\s*(2|hai)\b/iu, isoDay: 1 },
      { pattern: /\bthứ\s*(3|ba)\b/iu, isoDay: 2 },
      { pattern: /\bthứ\s*(4|tư)\b/iu, isoDay: 3 },
      { pattern: /\bthứ\s*(5|năm)\b/iu, isoDay: 4 },
      { pattern: /\bthứ\s*(6|sáu)\b/iu, isoDay: 5 },
      { pattern: /\bthứ\s*(7|bảy)\b/iu, isoDay: 6 },
    ];

    for (const entry of weekdayMap) {
      if (entry.pattern.test(message)) {
        for (let offset = 1; offset <= 7; offset += 1) {
          const candidate = addDaysToDateString(todayLocal, offset);
          if (getIsoWeekday(candidate) === entry.isoDay) {
            return candidate;
          }
        }
      }
    }

    if (fallbackDate && fallbackDate >= todayLocal) {
      return fallbackDate;
    }

    for (let offset = 2; offset <= 6; offset += 1) {
      const candidate = addDaysToDateString(todayLocal, offset);
      if (getIsoWeekday(candidate) !== 7) {
        return candidate;
      }
    }
    return addDaysToDateString(todayLocal, 2);
  }

  private extractPreferredLocalTime(message: string): string | null {
    const colonMatch = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(message);
    if (colonMatch) {
      return `${colonMatch[1].padStart(2, '0')}:${colonMatch[2]}`;
    }

    const vnHourMatch = /\b([01]?\d|2[0-3])\s*h(?:\s*([0-5]\d))?\b/iu.exec(message);
    if (vnHourMatch) {
      const hour = Number.parseInt(vnHourMatch[1], 10);
      const minute = vnHourMatch[2] ? vnHourMatch[2] : '00';
      const adjustedHour =
        hour >= 1 && hour <= 5 && /\bchiều\b/iu.test(message) ? hour + 12 : hour;
      return `${String(adjustedHour).padStart(2, '0')}:${minute}`;
    }

    if (/\bchiều\b/iu.test(message)) {
      return '13:30';
    }
    if (/\bsáng\b/iu.test(message)) {
      return '09:00';
    }
    return null;
  }
}
