export type UserRole = 'CUSTOMER' | 'SERVICE_ADVISOR' | 'WORKSHOP_MANAGER';
export type PowertrainType = 'ICE' | 'HYBRID' | 'EV';
export type SkillCode =
  | 'GENERAL_MAINTENANCE'
  | 'BRAKE_CHASSIS'
  | 'AC_ELECTRICAL'
  | 'DIAGNOSTICS'
  | 'EV_HIGH_VOLTAGE';

export type AppointmentStatus =
  | 'CONFIRMED'
  | 'AWAITING_REASSIGNMENT'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type ArrivalConfirmationStatus = 'UNVERIFIED' | 'VERIFIED';
export type BookingChannel = 'WEB' | 'AI_CHAT' | 'WALK_IN';
export type BayDailyStatus = 'OPEN' | 'MAINTENANCE' | 'CLOSED_HOLIDAY';
export type RosterAttendanceStatus = 'SCHEDULED' | 'ON_DUTY' | 'SICK_LEAVE' | 'OFF';
export type ResourceBlockType = 'MAINTENANCE' | 'STAFF_UNAVAILABLE' | 'BREAK';
export type DemoPersona = 'CUSTOMER_MINH' | 'ADVISOR_LAN' | 'MANAGER_HUNG';

export interface ActionEnvelope<T> {
  success: boolean;
  data: T | null;
  error: {
    errorCode: string;
    message: string;
    statusCode: number;
  } | null;
}

export interface VehicleSummary {
  id: string;
  customerId?: string;
  vin: string;
  licensePlate: string;
  make: string;
  model: string;
  year: number;
  powertrain: PowertrainType;
  currentMileageKm: number;
}

export interface DealershipSummary {
  id: string;
  code: string;
  name: string;
  address: string;
  timezone: string;
  defaultOpenTime?: string;
  defaultCloseTime?: string;
  slotStepMinutes?: number;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  dealershipId: string | null;
  vehicles?: VehicleSummary[];
  dealership?: DealershipSummary | null;
  createdAt: string;
}

export interface AuthSessionResponse {
  user: UserProfile;
  accessToken: string;
}

export interface ServiceTypeItem {
  id: string;
  code: string;
  name: string;
  description: string;
  durationMinutes: number;
  requiredSkill: SkillCode;
  compatiblePowertrains: PowertrainType[];
  estimatedPriceVnd: number;
}

export interface AvailableSlotItem {
  startTime: string;
  endTime: string;
  localStartTime: string;
  localEndTime: string;
  availableBaysCount: number;
  availableTechniciansCount: number;
}

export interface AvailabilityResponse {
  dealershipId: string;
  dealershipCode: string;
  serviceType: {
    id: string;
    code: string;
    name: string;
    durationMinutes: number;
    requiredSkill: SkillCode;
  };
  date: string;
  timezone: string;
  availableSlots: AvailableSlotItem[];
}

export interface AppointmentItem {
  id: string;
  bookingReference: string;
  status: AppointmentStatus;
  arrivalConfirmationStatus: ArrivalConfirmationStatus;
  bookingChannel: BookingChannel;
  startTime: string;
  endTime: string;
  reassignmentReason: string | null;
  customerNotes: string | null;
  cancelledReason: string | null;
  cancelledAt: string | null;
  verifiedAt: string | null;
  customerId: string;
  dealership: DealershipSummary;
  vehicle: {
    id: string;
    vin: string;
    licensePlate: string;
    make: string;
    model: string;
    year: number;
    powertrain: PowertrainType;
  };
  serviceType: {
    id: string;
    code: string;
    name: string;
    durationMinutes: number;
    requiredSkill: SkillCode;
  };
  serviceBay: {
    id: string;
    bayCode: string;
    name: string;
  };
  technician: {
    id: string;
    employeeCode: string;
    fullName: string;
  };
  createdAt: string;
}

export interface AlternativeSlotSuggestion extends AvailableSlotItem {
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
  toolName: string;
  input: Record<string, unknown>;
  outcome: string;
  durationMs: number;
}

export interface ChatTurnTelemetry {
  providerMode: 'MOCK' | 'BEDROCK_LIVE';
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteInputTokens: number;
  cacheReadInputTokens: number;
  guardrailAction: string;
}

export interface ChatHistoryMessage {
  id: string;
  turnNumber: number;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM_BLOCK';
  content: string;
  citations: string[];
  groundingCard: ProposalGroundingCard | null;
  toolTraces: ChatToolTraceEntry[];
  appointmentId: string | null;
  createdAt: string;
}

export interface ActiveChatSession {
  id: string;
  bedrockSessionId: string;
  status: string;
  turnCount: number;
  rollingState: Record<string, unknown>;
  pendingProposal: Record<string, unknown> | null;
  messages: ChatHistoryMessage[];
}

export interface ChatTurnResponse {
  sessionId: string;
  turnNumber: number;
  reply: string;
  citations: string[];
  groundingCard: ProposalGroundingCard | null;
  confirmedAppointment: AppointmentItem | null;
  alternativeSlots: AlternativeSlotSuggestion[];
  trace: ChatToolTraceEntry[];
  telemetry: ChatTurnTelemetry;
}

export interface ResourceBlockItem {
  id: string;
  dealershipId: string;
  serviceBayId: string | null;
  technicianId: string | null;
  startTime: string;
  endTime: string;
  blockType: ResourceBlockType;
  reason: string;
  isActive: boolean;
}

export interface DashboardBayRow {
  scheduleId: string;
  serviceBayId: string;
  bayCode: string;
  bayName: string;
  isActive: boolean;
  bayStatus: BayDailyStatus;
  openTime: string;
  closeTime: string;
  notes: string | null;
  appointments: AppointmentItem[];
  resourceBlocks: ResourceBlockItem[];
}

export interface DashboardTechnicianRow {
  rosterId: string;
  technicianId: string;
  employeeCode: string;
  fullName: string;
  skills: SkillCode[];
  isActive: boolean;
  attendanceStatus: RosterAttendanceStatus;
  shiftStart: string;
  shiftEnd: string;
  absenceReason: string | null;
  appointments: AppointmentItem[];
  resourceBlocks: ResourceBlockItem[];
}

export interface PreArrivalQueueItem {
  appointmentId: string;
  bookingReference: string;
  startTime: string;
  endTime: string;
  customerFullName: string;
  customerPhone: string;
  vehicleLabel: string;
  serviceName: string;
  bayName: string;
  technicianFullName: string;
}

export interface DailyDashboardData {
  dealership: DealershipSummary;
  date: string;
  metrics: {
    confirmedCount: number;
    inProgressCount: number;
    completedCount: number;
    awaitingReassignmentCount: number;
    pendingPreArrivalCount: number;
    bayUtilizationRate: number;
  };
  bayRows: DashboardBayRow[];
  technicianRows: DashboardTechnicianRow[];
  preArrivalQueue: PreArrivalQueueItem[];
  awaitingReassignmentQueue: AppointmentItem[];
}

export interface ReplacementOptionsResponse {
  appointmentId: string;
  status: AppointmentStatus;
  reassignmentReason: string | null;
  requiredSkill: SkillCode;
  startTime: string;
  endTime: string;
  currentBayStillValid: boolean;
  currentTechnicianStillValid: boolean;
  eligibleTechnicians: Array<{
    id: string;
    employeeCode: string;
    fullName: string;
    skills: SkillCode[];
    bookedMinutesOnDate: number;
  }>;
  eligibleBays: Array<{
    id: string;
    bayCode: string;
    name: string;
    bookedMinutesOnDate: number;
  }>;
}
