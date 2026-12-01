import { PowertrainType } from '@prisma/client';
import { JwtPayload } from '../../auth/interfaces/jwt-payload.interface';
import { AppointmentResponseDto } from '../../scheduling/dto/appointment.dto';
import { AvailableSlotDto } from '../../scheduling/dto/availability.dto';

export const CHAT_ORCHESTRATOR_PORT = Symbol('CHAT_ORCHESTRATOR_PORT');

export interface PendingBookingProposal {
  proposalTurn: number;
  dealershipId: string;
  dealershipCode: string;
  dealershipName: string;
  vehicleId: string;
  vehicleLabel: string;
  serviceTypeId: string;
  serviceCode: string;
  serviceName: string;
  durationMinutes: number;
  requiredSkill: string;
  date: string;
  startTimeIso: string;
  endTimeIso: string;
  localStartTime: string;
  localEndTime: string;
}

export interface ChatRollingState {
  vehicleId?: string;
  dealershipCode?: string;
  serviceCode?: string;
  targetDate?: string;
  preferredLocalTime?: string;
}

export interface AlternativeSlotSuggestion extends AvailableSlotDto {
  date: string;
}

export type ChatGuidedActionType =
  | 'SELECT_SERVICE'
  | 'SWITCH_DATE'
  | 'SWITCH_DEALERSHIP'
  | 'CONFIRM_SLOT';

export interface ChatGuidedAction {
  type: ChatGuidedActionType;
  serviceCode?: string;
  dealershipCode?: string;
  date?: string;
  startTimeIso?: string;
  vehicleId?: string;
}

export interface GuidedMenuOption {
  optionType: 'SERVICE' | 'DEALERSHIP' | 'DATE';
  code: string;
  label: string;
  description?: string;
  guideId?: string;
  durationMinutes?: number;
  requiredSkill?: string;
}

export interface ProposalGroundingCard {
  cardType:
    | 'AWAITING_CONFIRMATION'
    | 'CONFIRMED_BOOKING'
    | 'CONFLICT_ALTERNATIVES'
    | 'OUT_OF_SCOPE_NOTICE'
    | 'GUIDED_MENU';
  dealershipCode?: string;
  dealershipName?: string;
  vehicleId?: string;
  vehicleLabel?: string;
  serviceCode?: string;
  serviceName?: string;
  durationMinutes?: number;
  requiredSkill?: string;
  date?: string;
  localStartTime?: string;
  localEndTime?: string;
  startTimeIso?: string;
  bookingReference?: string;
  bayName?: string;
  technicianFullName?: string;
  alternativeSlots?: AlternativeSlotSuggestion[];
  guidedTitle?: string;
  guidedOptions?: GuidedMenuOption[];
}

export interface ChatToolTraceEntry {
  step: number;
  toolName:
    | 'searchServiceGuides'
    | 'checkSlotAvailability'
    | 'createConfirmedAppointment'
    | 'cancelMyAppointment';
  input: Record<string, unknown>;
  outcome: string;
  durationMs: number;
}

export type GuardrailActionType = 'NONE' | 'BLOCKED_INPUT' | 'OUTPUT_SANITIZED';

export interface ChatTurnTelemetry {
  providerMode: 'MOCK' | 'BEDROCK_LIVE';
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteInputTokens: number;
  cacheReadInputTokens: number;
  guardrailAction: GuardrailActionType;
}

export interface CustomerVehicleProfileItem {
  id: string;
  vin: string;
  licensePlate: string;
  make: string;
  model: string;
  year: number;
  powertrain: PowertrainType;
  currentMileageKm: number;
}

export interface DealershipSummaryItem {
  id: string;
  code: string;
  name: string;
  timezone: string;
}

export interface ChatHistoryTurnItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatTurnExecutionContext {
  sessionId: string;
  bedrockSessionId: string;
  bedrockMemoryId: string | null;
  currentTurnNumber: number;
  currentUser: JwtPayload;
  rawUserMessage: string;
  escapedUserMessage: string;
  wrappedXmlUserMessage: string;
  todayLocalDate: string;
  customerVehicles: CustomerVehicleProfileItem[];
  dealerships: DealershipSummaryItem[];
  preferredDealershipCode: string;
  selectedVehicleId?: string;
  rollingState: ChatRollingState;
  pendingProposal: PendingBookingProposal | null;
  recentMessages?: ChatHistoryTurnItem[];
}

export interface ChatOrchestratorOutput {
  reply: string;
  citations: string[];
  groundingCard: ProposalGroundingCard | null;
  confirmedAppointment: AppointmentResponseDto | null;
  cancelledAppointment: AppointmentResponseDto | null;
  alternativeSlots: AlternativeSlotSuggestion[];
  updatedRollingState: ChatRollingState;
  updatedPendingProposal: PendingBookingProposal | null;
  trace: ChatToolTraceEntry[];
  telemetry: Omit<ChatTurnTelemetry, 'latencyMs'>;
}

export interface ChatOrchestratorPort {
  processTurn(ctx: ChatTurnExecutionContext): Promise<ChatOrchestratorOutput>;
}
