import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AppointmentResponseDto } from '../../scheduling/dto/appointment.dto';
import {
  AlternativeSlotSuggestion,
  ChatGuidedActionType,
  ChatRollingState,
  ChatToolTraceEntry,
  ChatTurnTelemetry,
  PendingBookingProposal,
  ProposalGroundingCard,
} from '../interfaces/chat.interfaces';

const GUIDED_ACTION_TYPES: readonly ChatGuidedActionType[] = [
  'SELECT_SERVICE',
  'SWITCH_DATE',
  'SWITCH_DEALERSHIP',
  'CONFIRM_SLOT',
];

export class ChatGuidedActionDto {
  @ApiProperty({ enum: GUIDED_ACTION_TYPES, example: 'SELECT_SERVICE' })
  @IsIn(GUIDED_ACTION_TYPES)
  type!: ChatGuidedActionType;

  @ApiPropertyOptional({ example: 'MAINT_MAJOR_40K' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  serviceCode?: string;

  @ApiPropertyOptional({ example: 'HCM_Q7' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  dealershipCode?: string;

  @ApiPropertyOptional({ example: '2026-12-05', description: 'Local date YYYY-MM-DD' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;

  @ApiPropertyOptional({
    example: '2026-12-05T02:00:00.000Z',
    description: 'UTC ISO-8601 start time for CONFIRM_SLOT',
  })
  @IsOptional()
  @IsISO8601()
  startTimeIso?: string;

  @ApiPropertyOptional({ description: 'Explicit vehicle UUID override for guided booking' })
  @IsOptional()
  @IsUUID()
  vehicleId?: string;
}

export class SendChatMessageDto {
  @ApiProperty({
    example: 'Xe CR-V của anh đi gần 4 vạn km rồi, sáng thứ 7 tuần này Quận 7 lúc 9h còn chỗ không?',
    minLength: 1,
    maxLength: 1000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  message!: string;

  @ApiPropertyOptional({ description: 'Optional existing chat session UUID' })
  @IsOptional()
  @IsUUID()
  sessionId?: string;

  @ApiPropertyOptional({ description: 'Currently selected customer vehicle UUID in the UI' })
  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @ApiPropertyOptional({ example: 'HCM_Q7' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  dealershipCode?: string;

  @ApiPropertyOptional({
    type: () => ChatGuidedActionDto,
    description:
      'Optional structured guided-menu action for deterministic button interactions (still enforces Server-Side Two-Turn Gate & ACID booking)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChatGuidedActionDto)
  guidedAction?: ChatGuidedActionDto;
}

export class ChatTurnResponseDto {
  @ApiProperty()
  sessionId!: string;

  @ApiProperty()
  turnNumber!: number;

  @ApiProperty()
  reply!: string;

  @ApiProperty({ isArray: true, type: String })
  citations!: string[];

  @ApiPropertyOptional({ nullable: true })
  groundingCard!: ProposalGroundingCard | null;

  @ApiPropertyOptional({ type: () => AppointmentResponseDto, nullable: true })
  confirmedAppointment!: AppointmentResponseDto | null;

  @ApiProperty({ isArray: true })
  alternativeSlots!: AlternativeSlotSuggestion[];

  @ApiProperty({ isArray: true })
  trace!: ChatToolTraceEntry[];

  @ApiProperty()
  telemetry!: ChatTurnTelemetry;
}

export class ChatHistoryMessageDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  turnNumber!: number;

  @ApiProperty({ example: 'USER' })
  role!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty({ isArray: true, type: String })
  citations!: string[];

  @ApiPropertyOptional({ nullable: true })
  groundingCard!: ProposalGroundingCard | null;

  @ApiProperty({ isArray: true })
  toolTraces!: ChatToolTraceEntry[];

  @ApiPropertyOptional({ nullable: true })
  appointmentId!: string | null;

  @ApiProperty()
  createdAt!: string;
}

export class ActiveChatSessionResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  bedrockSessionId!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  turnCount!: number;

  @ApiProperty()
  rollingState!: ChatRollingState;

  @ApiPropertyOptional({ nullable: true })
  pendingProposal!: PendingBookingProposal | null;

  @ApiProperty({ type: () => [ChatHistoryMessageDto] })
  messages!: ChatHistoryMessageDto[];
}
