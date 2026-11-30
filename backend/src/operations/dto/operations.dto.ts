import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BayDailyStatus,
  ResourceBlockType,
  RosterAttendanceStatus,
  SkillCode,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { AppointmentResponseDto } from '../../scheduling/dto/appointment.dto';

export class DailyDashboardQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-05',
    description: 'Local date in YYYY-MM-DD (defaults to today in dealership timezone)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be formatted as YYYY-MM-DD' })
  date?: string;

  @ApiPropertyOptional({
    description:
      'Optional ISO-8601 reference clock for evaluating the 90-minute pre-arrival queue window',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  referenceTime?: string;
}

export class CreateResourceBlockDto {
  @ApiPropertyOptional({ description: 'Target ServiceBay UUID (mutually exclusive with technicianId)' })
  @IsOptional()
  @IsUUID()
  serviceBayId?: string;

  @ApiPropertyOptional({ description: 'Target Technician UUID (mutually exclusive with serviceBayId)' })
  @IsOptional()
  @IsUUID()
  technicianId?: string;

  @ApiProperty({ example: '2026-12-05T06:00:00.000Z' })
  @IsISO8601({ strict: true })
  startTime!: string;

  @ApiProperty({ example: '2026-12-05T07:30:00.000Z' })
  @IsISO8601({ strict: true })
  endTime!: string;

  @ApiProperty({ enum: ResourceBlockType, example: ResourceBlockType.MAINTENANCE })
  @IsEnum(ResourceBlockType)
  blockType!: ResourceBlockType;

  @ApiProperty({ example: 'Bảo trì van thủy lực cầu nâng #1', maxLength: 255 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 255)
  reason!: string;
}

export class UpdateTechnicianRosterDto {
  @ApiProperty({ enum: RosterAttendanceStatus, example: RosterAttendanceStatus.SICK_LEAVE })
  @IsEnum(RosterAttendanceStatus)
  attendanceStatus!: RosterAttendanceStatus;

  @ApiPropertyOptional({ example: 'Nghỉ ốm đột xuất buổi sáng', maxLength: 255 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(255)
  absenceReason?: string;
}

export class UpdateBayScheduleDto {
  @ApiProperty({ enum: BayDailyStatus, example: BayDailyStatus.MAINTENANCE })
  @IsEnum(BayDailyStatus)
  bayStatus!: BayDailyStatus;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(255)
  notes?: string;
}

export class UpdateTechnicianActiveDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isActive!: boolean;
}

export class CreateDealershipHolidayDto {
  @ApiProperty({ example: '2026-12-25' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'holidayDate must be formatted as YYYY-MM-DD' })
  holidayDate!: string;

  @ApiProperty({ example: 'Ngày Kiểm Kê Xưởng Cuối Năm', maxLength: 150 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 150)
  name!: string;
}

export class ResourceBlockItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  dealershipId!: string;

  @ApiPropertyOptional({ nullable: true })
  serviceBayId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  technicianId!: string | null;

  @ApiProperty()
  startTime!: string;

  @ApiProperty()
  endTime!: string;

  @ApiProperty({ enum: ResourceBlockType })
  blockType!: ResourceBlockType;

  @ApiProperty()
  reason!: string;

  @ApiProperty()
  isActive!: boolean;
}

export class CreateResourceBlockResponseDto {
  @ApiProperty({ type: () => ResourceBlockItemDto })
  resourceBlock!: ResourceBlockItemDto;

  @ApiProperty({ type: () => [AppointmentResponseDto] })
  impactedAppointments!: AppointmentResponseDto[];
}

export class DashboardBayRowDto {
  @ApiProperty()
  scheduleId!: string;

  @ApiProperty()
  serviceBayId!: string;

  @ApiProperty()
  bayCode!: string;

  @ApiProperty()
  bayName!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ enum: BayDailyStatus })
  bayStatus!: BayDailyStatus;

  @ApiProperty()
  openTime!: string;

  @ApiProperty()
  closeTime!: string;

  @ApiPropertyOptional({ nullable: true })
  notes!: string | null;

  @ApiProperty({ type: () => [AppointmentResponseDto] })
  appointments!: AppointmentResponseDto[];

  @ApiProperty({ type: () => [ResourceBlockItemDto] })
  resourceBlocks!: ResourceBlockItemDto[];
}

export class DashboardTechnicianRowDto {
  @ApiProperty()
  rosterId!: string;

  @ApiProperty()
  technicianId!: string;

  @ApiProperty()
  employeeCode!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ enum: SkillCode, isArray: true })
  skills!: SkillCode[];

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ enum: RosterAttendanceStatus })
  attendanceStatus!: RosterAttendanceStatus;

  @ApiProperty()
  shiftStart!: string;

  @ApiProperty()
  shiftEnd!: string;

  @ApiPropertyOptional({ nullable: true })
  absenceReason!: string | null;

  @ApiProperty({ type: () => [AppointmentResponseDto] })
  appointments!: AppointmentResponseDto[];

  @ApiProperty({ type: () => [ResourceBlockItemDto] })
  resourceBlocks!: ResourceBlockItemDto[];
}

export class PreArrivalQueueItemDto {
  @ApiProperty()
  appointmentId!: string;

  @ApiProperty()
  bookingReference!: string;

  @ApiProperty()
  startTime!: string;

  @ApiProperty()
  endTime!: string;

  @ApiProperty()
  customerFullName!: string;

  @ApiProperty()
  customerPhone!: string;

  @ApiProperty()
  vehicleLabel!: string;

  @ApiProperty()
  serviceName!: string;

  @ApiProperty()
  bayName!: string;

  @ApiProperty()
  technicianFullName!: string;
}

export class DailyDashboardMetricsDto {
  @ApiProperty()
  confirmedCount!: number;

  @ApiProperty()
  inProgressCount!: number;

  @ApiProperty()
  completedCount!: number;

  @ApiProperty()
  awaitingReassignmentCount!: number;

  @ApiProperty()
  pendingPreArrivalCount!: number;

  @ApiProperty({ example: 0.42 })
  bayUtilizationRate!: number;
}

export class DailyDashboardResponseDto {
  @ApiProperty()
  dealership!: {
    id: string;
    code: string;
    name: string;
    address: string;
    timezone: string;
    defaultOpenTime: string;
    defaultCloseTime: string;
    slotStepMinutes: number;
  };

  @ApiProperty({ example: '2026-12-05' })
  date!: string;

  @ApiProperty({ type: () => DailyDashboardMetricsDto })
  metrics!: DailyDashboardMetricsDto;

  @ApiProperty({ type: () => [DashboardBayRowDto] })
  bayRows!: DashboardBayRowDto[];

  @ApiProperty({ type: () => [DashboardTechnicianRowDto] })
  technicianRows!: DashboardTechnicianRowDto[];

  @ApiProperty({ type: () => [PreArrivalQueueItemDto] })
  preArrivalQueue!: PreArrivalQueueItemDto[];

  @ApiProperty({ type: () => [AppointmentResponseDto] })
  awaitingReassignmentQueue!: AppointmentResponseDto[];
}
