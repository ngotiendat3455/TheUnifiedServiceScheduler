import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AppointmentStatus, SkillCode } from '@prisma/client';
import { IsIn, IsISO8601, IsOptional, IsUUID } from 'class-validator';

export class ManualReassignDto {
  @ApiPropertyOptional({ description: 'Replacement Technician UUID (same dealership, qualified & free)' })
  @IsOptional()
  @IsUUID()
  technicianId?: string;

  @ApiPropertyOptional({ description: 'Replacement ServiceBay UUID (same dealership, open & free)' })
  @IsOptional()
  @IsUUID()
  serviceBayId?: string;
}

export class RescheduleAppointmentDto {
  @ApiProperty({
    example: '2026-12-07T02:00:00.000Z',
    description: 'New appointment start time in ISO-8601 UTC format',
  })
  @IsISO8601({ strict: true })
  newStartTime!: string;
}

export class UpdateAppointmentStatusDto {
  @ApiProperty({
    enum: [AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED],
    example: AppointmentStatus.IN_PROGRESS,
  })
  @IsIn([AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED])
  status!: typeof AppointmentStatus.IN_PROGRESS | typeof AppointmentStatus.COMPLETED;
}

export class EligibleTechnicianOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  employeeCode!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ enum: SkillCode, isArray: true })
  skills!: SkillCode[];

  @ApiProperty()
  bookedMinutesOnDate!: number;
}

export class EligibleBayOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  bayCode!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  bookedMinutesOnDate!: number;
}

export class ReplacementOptionsResponseDto {
  @ApiProperty()
  appointmentId!: string;

  @ApiProperty({ enum: AppointmentStatus })
  status!: AppointmentStatus;

  @ApiPropertyOptional({ nullable: true })
  reassignmentReason!: string | null;

  @ApiProperty({ enum: SkillCode })
  requiredSkill!: SkillCode;

  @ApiProperty()
  startTime!: string;

  @ApiProperty()
  endTime!: string;

  @ApiProperty()
  currentBayStillValid!: boolean;

  @ApiProperty()
  currentTechnicianStillValid!: boolean;

  @ApiProperty({ type: () => [EligibleTechnicianOptionDto] })
  eligibleTechnicians!: EligibleTechnicianOptionDto[];

  @ApiProperty({ type: () => [EligibleBayOptionDto] })
  eligibleBays!: EligibleBayOptionDto[];
}
