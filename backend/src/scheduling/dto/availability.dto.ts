import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SkillCode } from '@prisma/client';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class CheckAvailabilityQueryDto {
  @ApiProperty({ description: 'Target dealership UUID' })
  @IsUUID()
  dealershipId!: string;

  @ApiProperty({ description: 'Target service package UUID' })
  @IsUUID()
  serviceTypeId!: string;

  @ApiProperty({ example: '2026-12-05', description: 'Local date in YYYY-MM-DD format' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be formatted as YYYY-MM-DD' })
  date!: string;

  @ApiPropertyOptional({
    description: 'Optional customer vehicle UUID for early powertrain compatibility validation',
  })
  @IsOptional()
  @IsUUID()
  vehicleId?: string;
}

export class AvailabilityServiceTypeSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  durationMinutes!: number;

  @ApiProperty({ enum: SkillCode })
  requiredSkill!: SkillCode;
}

export class AvailableSlotDto {
  @ApiProperty({ example: '2026-12-05T02:00:00.000Z' })
  startTime!: string;

  @ApiProperty({ example: '2026-12-05T04:00:00.000Z' })
  endTime!: string;

  @ApiProperty({ example: '09:00' })
  localStartTime!: string;

  @ApiProperty({ example: '11:00' })
  localEndTime!: string;

  @ApiProperty({ example: 3 })
  availableBaysCount!: number;

  @ApiProperty({ example: 3 })
  availableTechniciansCount!: number;
}

export class AvailabilityResponseDto {
  @ApiProperty()
  dealershipId!: string;

  @ApiProperty()
  dealershipCode!: string;

  @ApiProperty({ type: () => AvailabilityServiceTypeSummaryDto })
  serviceType!: AvailabilityServiceTypeSummaryDto;

  @ApiProperty({ example: '2026-12-05' })
  date!: string;

  @ApiProperty({ example: 'Asia/Ho_Chi_Minh' })
  timezone!: string;

  @ApiProperty({ type: () => [AvailableSlotDto] })
  availableSlots!: AvailableSlotDto[];
}
