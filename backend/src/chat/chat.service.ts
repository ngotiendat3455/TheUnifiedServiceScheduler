import * as crypto from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { DomainException } from '../common/errors/domain.exception';
import { formatLocalDateInTimezone } from '../common/time/timezone.util';
import { AppEnv } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { DEALERSHIP_CODES } from '../database/seed-constants';
import {
  ActiveChatSessionResponseDto,
  ChatTurnResponseDto,
  SendChatMessageDto,
} from './dto/chat.dto';
import {
  ChatOrchestratorPort,
  ChatRollingState,
  ChatToolTraceEntry,
  ChatTurnTelemetry,
  PendingBookingProposal,
  ProposalGroundingCard,
} from './interfaces/chat.interfaces';
import { ChatGuidedActionService } from './guided/chat-guided-action.service';
import { BedrockAgentOrchestrator } from './orchestrators/bedrock-agent.orchestrator';
import { MockChatOrchestrator } from './orchestrators/mock-chat.orchestrator';
import { ChatSafetyService } from './safety/chat-safety.service';
import { MetricsService } from '../observability/metrics.service';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly safetyService: ChatSafetyService,
    private readonly guidedActionService: ChatGuidedActionService,
    private readonly mockOrchestrator: MockChatOrchestrator,
    private readonly bedrockOrchestrator: BedrockAgentOrchestrator,
    private readonly metricsService: MetricsService,
  ) {}

  async sendMessage(
    currentUser: JwtPayload,
    dto: SendChatMessageDto,
  ): Promise<ChatTurnResponseDto> {
    const startMs = Date.now();
    this.safetyService.enforceUserRateLimit(currentUser.sub);

    // STEP 1 — Validate Input, Escape XML, Load/Create Session, Save USER Message
    const sanitized = this.safetyService.sanitizeAndWrapInput(dto.message);
    const session = await this.resolveOrCreateSession(currentUser.sub, dto.sessionId);

    const nextTurnNumber = session.turnCount + 1;

    await this.prisma.$transaction([
      this.prisma.chatSession.update({
        where: { id: session.id },
        data: {
          turnCount: nextTurnNumber,
          lastMessageAt: new Date(),
        },
      }),
      this.prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          turnNumber: nextTurnNumber,
          role: 'USER',
          content: sanitized.escapedText,
        },
      }),
    ]);

    // Evaluate Input Guardrail (PROMPT_ATTACK / XML Breakout)
    const attackCheck = this.safetyService.evaluateInputGuardrail(sanitized.cleanText);
    if (attackCheck.blocked) {
      const telemetry: ChatTurnTelemetry = {
        providerMode: this.getProviderMode(),
        latencyMs: Date.now() - startMs,
        inputTokens: 0,
        outputTokens: 0,
        cacheWriteInputTokens: 0,
        cacheReadInputTokens: 0,
        guardrailAction: 'BLOCKED_INPUT',
      };

      const refusal = attackCheck.refusalMessage!;
      await this.prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          turnNumber: nextTurnNumber,
          role: 'SYSTEM_BLOCK',
          content: refusal,
          telemetry: telemetry as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        sessionId: session.id,
        turnNumber: nextTurnNumber,
        reply: refusal,
        citations: [],
        groundingCard: null,
        confirmedAppointment: null,
        alternativeSlots: [],
        trace: [],
        telemetry,
      };
    }

    // Build $0 Long-Term SQL Profile Context (Vehicles + Recent Dealership + Recent Session Turns)
    const [customerVehicles, dealerships, recentAppointment, priorMessages] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { customerId: currentUser.sub },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          vin: true,
          licensePlate: true,
          make: true,
          model: true,
          year: true,
          powertrain: true,
          currentMileageKm: true,
        },
      }),
      this.prisma.dealership.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, timezone: true },
      }),
      this.prisma.appointment.findFirst({
        where: { customerId: currentUser.sub },
        orderBy: { createdAt: 'desc' },
        include: { dealership: { select: { code: true } } },
      }),
      this.prisma.chatMessage.findMany({
        where: {
          sessionId: session.id,
          turnNumber: { lt: nextTurnNumber },
          role: { in: ['USER', 'ASSISTANT'] },
        },
        orderBy: [{ turnNumber: 'desc' }, { createdAt: 'desc' }],
        take: 10,
        select: { role: true, content: true },
      }),
    ]);

    const recentMessages = priorMessages
      .reverse()
      .map((m) => ({
        role: (m.role === 'USER' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: m.content,
      }));

    const rollingState = this.parseRollingState(session.rollingState);
    if (dto.vehicleId) {
      rollingState.vehicleId = dto.vehicleId;
    }
    if (dto.dealershipCode) {
      rollingState.dealershipCode = dto.dealershipCode;
    }

    const pendingProposal = this.parsePendingProposal(session.pendingProposal);
    const preferredDealershipCode =
      dto.dealershipCode ??
      rollingState.dealershipCode ??
      recentAppointment?.dealership.code ??
      DEALERSHIP_CODES.HCM_Q7;

    const primaryTz = dealerships[0]?.timezone ?? 'Asia/Ho_Chi_Minh';
    const todayLocalDate = formatLocalDateInTimezone(new Date(), primaryTz);

    const executionContext = {
      sessionId: session.id,
      bedrockSessionId: session.bedrockSessionId,
      bedrockMemoryId: session.bedrockMemoryId,
      currentTurnNumber: nextTurnNumber,
      currentUser,
      rawUserMessage: sanitized.cleanText,
      escapedUserMessage: sanitized.escapedText,
      wrappedXmlUserMessage: sanitized.wrappedXml,
      todayLocalDate,
      customerVehicles,
      dealerships,
      preferredDealershipCode,
      selectedVehicleId: dto.vehicleId,
      rollingState,
      pendingProposal,
      recentMessages,
    };

    const orchResult = dto.guidedAction
      ? await this.guidedActionService.executeGuidedAction(
          executionContext,
          dto.guidedAction,
          this.getProviderMode(),
        )
      : await this.selectOrchestrator().processTurn(executionContext);

    // STEP 4 — Validate Output (`DB-Backed Booking Proof` + Grounding) & Persist
    const outputValidation = this.safetyService.validateAssistantOutput({
      reply: orchResult.reply,
      confirmedAppointment: orchResult.confirmedAppointment,
      cancelledAppointment: orchResult.cancelledAppointment,
    });

    const finalTelemetry: ChatTurnTelemetry = {
      ...orchResult.telemetry,
      latencyMs: Date.now() - startMs,
      guardrailAction:
        outputValidation.guardrailAction !== 'NONE'
          ? outputValidation.guardrailAction
          : orchResult.telemetry.guardrailAction,
    };

    this.metricsService.recordAiInvocation({
      latencyMs: finalTelemetry.latencyMs,
      inputTokens: finalTelemetry.inputTokens,
      outputTokens: finalTelemetry.outputTokens,
      cacheWriteInputTokens: finalTelemetry.cacheWriteInputTokens,
      cacheReadInputTokens: finalTelemetry.cacheReadInputTokens,
    });

    await this.prisma.$transaction([
      this.prisma.chatSession.update({
        where: { id: session.id },
        data: {
          rollingState: orchResult.updatedRollingState as unknown as Prisma.InputJsonValue,
          pendingProposal: orchResult.updatedPendingProposal
            ? (orchResult.updatedPendingProposal as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
          lastMessageAt: new Date(),
        },
      }),
      this.prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          turnNumber: nextTurnNumber,
          role: 'ASSISTANT',
          content: outputValidation.validatedReply,
          citations: orchResult.citations as unknown as Prisma.InputJsonValue,
          groundingCard: orchResult.groundingCard
            ? (orchResult.groundingCard as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
          toolTraces: orchResult.trace as unknown as Prisma.InputJsonValue,
          telemetry: finalTelemetry as unknown as Prisma.InputJsonValue,
          appointmentId: orchResult.confirmedAppointment?.id ?? null,
        },
      }),
    ]);

    return {
      sessionId: session.id,
      turnNumber: nextTurnNumber,
      reply: outputValidation.validatedReply,
      citations: orchResult.citations,
      groundingCard: orchResult.groundingCard,
      confirmedAppointment: orchResult.confirmedAppointment,
      alternativeSlots: orchResult.alternativeSlots,
      trace: orchResult.trace,
      telemetry: finalTelemetry,
    };
  }

  async getActiveSession(currentUser: JwtPayload): Promise<ActiveChatSessionResponseDto> {
    let session = await this.prisma.chatSession.findFirst({
      where: { userId: currentUser.sub, status: 'ACTIVE' },
      orderBy: { lastMessageAt: 'desc' },
      include: {
        messages: {
          orderBy: [{ turnNumber: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });

    if (!session) {
      session = await this.prisma.chatSession.create({
        data: {
          userId: currentUser.sub,
          bedrockSessionId: `bds-${crypto.randomUUID()}`,
          bedrockMemoryId: this.isAgentMemoryEnabled() ? `mem-${currentUser.sub}` : null,
          status: 'ACTIVE',
          turnCount: 0,
        },
        include: {
          messages: true,
        },
      });
    }

    return this.toSessionDto(session);
  }

  async startNewSession(currentUser: JwtPayload): Promise<ActiveChatSessionResponseDto> {
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.chatSession.updateMany({
        where: { userId: currentUser.sub, status: 'ACTIVE' },
        data: { status: 'CLOSED' },
      });

      return tx.chatSession.create({
        data: {
          userId: currentUser.sub,
          bedrockSessionId: `bds-${crypto.randomUUID()}`,
          bedrockMemoryId: this.isAgentMemoryEnabled() ? `mem-${currentUser.sub}` : null,
          status: 'ACTIVE',
          turnCount: 0,
        },
        include: {
          messages: true,
        },
      });
    });

    return this.toSessionDto(created);
  }

  private async resolveOrCreateSession(userId: string, requestedSessionId?: string) {
    if (requestedSessionId) {
      const existing = await this.prisma.chatSession.findUnique({
        where: { id: requestedSessionId },
      });
      if (!existing) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ENTITY_NOT_FOUND',
          `Chat session "${requestedSessionId}" was not found.`,
        );
      }
      if (existing.userId !== userId) {
        throw new DomainException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_RESOURCE_OWNERSHIP',
          'You cannot access another user’s chat session.',
        );
      }
      return existing;
    }

    const active = await this.prisma.chatSession.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { lastMessageAt: 'desc' },
    });

    if (active) {
      return active;
    }

    return this.prisma.chatSession.create({
      data: {
        userId,
        bedrockSessionId: `bds-${crypto.randomUUID()}`,
        bedrockMemoryId: this.isAgentMemoryEnabled() ? `mem-${userId}` : null,
        status: 'ACTIVE',
        turnCount: 0,
      },
    });
  }

  private selectOrchestrator(): ChatOrchestratorPort {
    return this.getProviderMode() === 'BEDROCK_LIVE'
      ? this.bedrockOrchestrator
      : this.mockOrchestrator;
  }

  private getProviderMode(): 'MOCK' | 'BEDROCK_LIVE' {
    if (process.env.CHAT_PROVIDER_MODE === 'BEDROCK_LIVE') {
      return 'BEDROCK_LIVE';
    }
    if (process.env.CHAT_PROVIDER_MODE === 'MOCK') {
      return 'MOCK';
    }
    return this.configService.get('CHAT_PROVIDER_MODE', { infer: true });
  }

  private isAgentMemoryEnabled(): boolean {
    if (process.env.ENABLE_BEDROCK_AGENT_MEMORY !== undefined) {
      return process.env.ENABLE_BEDROCK_AGENT_MEMORY === 'true';
    }
    return this.configService.get('ENABLE_BEDROCK_AGENT_MEMORY', { infer: true });
  }

  private parseRollingState(raw: Prisma.JsonValue): ChatRollingState {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as unknown as ChatRollingState;
    }
    return {};
  }

  private parsePendingProposal(raw: Prisma.JsonValue | null): PendingBookingProposal | null {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const candidate = raw as Record<string, unknown>;
      if (typeof candidate.proposalTurn === 'number' && typeof candidate.serviceCode === 'string') {
        return raw as unknown as PendingBookingProposal;
      }
    }
    return null;
  }

  private toSessionDto(
    session: Prisma.ChatSessionGetPayload<{ include: { messages: true } }>,
  ): ActiveChatSessionResponseDto {
    return {
      id: session.id,
      bedrockSessionId: session.bedrockSessionId,
      status: session.status,
      turnCount: session.turnCount,
      rollingState: this.parseRollingState(session.rollingState),
      pendingProposal: this.parsePendingProposal(session.pendingProposal),
      messages: session.messages.map((m) => ({
        id: m.id,
        turnNumber: m.turnNumber,
        role: m.role,
        content: m.content,
        citations: Array.isArray(m.citations) ? (m.citations as string[]) : [],
        groundingCard:
          m.groundingCard && typeof m.groundingCard === 'object'
            ? (m.groundingCard as unknown as ProposalGroundingCard)
            : null,
        toolTraces: Array.isArray(m.toolTraces)
          ? (m.toolTraces as unknown as ChatToolTraceEntry[])
          : [],
        appointmentId: m.appointmentId,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }
}
