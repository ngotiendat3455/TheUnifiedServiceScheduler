import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AppointmentStatus,
  ArrivalConfirmationStatus,
  BookingChannel,
  PowertrainType,
  SkillCode,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateAppointmentDto {
  @ApiProperty({ description: 'Target dealership UUID' })
  @IsUUID()
  dealershipId!: string;

  @ApiProperty({ description: 'Customer vehicle UUID' })
  @IsUUID()
  vehicleId!: string;

  @ApiProperty({ description: 'Standardized service package UUID' })
  @IsUUID()
  serviceTypeId!: string;

  @ApiProperty({
    example: '2026-12-05T02:00:00.000Z',
    description: 'Appointment start timestamp in ISO-8601 UTC format',
  })
  @IsISO8601({ strict: true })
  startTime!: string;

  @ApiPropertyOptional({
    description:
      'Optional customer UUID when Service Advisor or Workshop Manager books on behalf of a customer',
  })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ enum: BookingChannel })
  @IsOptional()
  @IsEnum(BookingChannel)
  bookingChannel?: BookingChannel;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(500)
  customerNotes?: string;
}

export class ListAppointmentsQueryDto {
  @ApiPropertyOptional({ example: '2026-12-05', description: 'Optional local date filter (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be formatted as YYYY-MM-DD' })
  date?: string;

  @ApiPropertyOptional({ enum: AppointmentStatus })
  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;
}

export class CancelAppointmentDto {
  @ApiPropertyOptional({ example: 'Customer requested schedule change', maxLength: 255 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(255)
  reason?: string;
}

export class AppointmentDealershipSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  address!: string;

  @ApiProperty()
  timezone!: string;
}

export class AppointmentVehicleSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  vin!: string;

  @ApiProperty()
  licensePlate!: string;

  @ApiProperty()
  make!: string;

  @ApiProperty()
  model!: string;

  @ApiProperty()
  year!: number;

  @ApiProperty({ enum: PowertrainType })
  powertrain!: PowertrainType;
}

export class AppointmentServiceTypeSummaryDto {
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

export class AppointmentBaySummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  bayCode!: string;

  @ApiProperty()
  name!: string;
}

export class AppointmentTechnicianSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  employeeCode!: string;

  @ApiProperty()
  fullName!: string;
}

export class AppointmentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'KLP-20261205-A1B2C3' })
  bookingReference!: string;

  @ApiProperty({ enum: AppointmentStatus })
  status!: AppointmentStatus;

  @ApiProperty({ enum: ArrivalConfirmationStatus })
  arrivalConfirmationStatus!: ArrivalConfirmationStatus;

  @ApiProperty({ enum: BookingChannel })
  bookingChannel!: BookingChannel;

  @ApiProperty()
  startTime!: string;

  @ApiProperty()
  endTime!: string;

  @ApiPropertyOptional({ nullable: true })
  reassignmentReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  customerNotes!: string | null;

  @ApiPropertyOptional({ nullable: true })
  cancelledReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  cancelledAt!: string | null;

  @ApiPropertyOptional({ nullable: true })
  verifiedAt!: string | null;

  @ApiProperty()
  customerId!: string;

  @ApiProperty({ type: () => AppointmentDealershipSummaryDto })
  dealership!: AppointmentDealershipSummaryDto;

  @ApiProperty({ type: () => AppointmentVehicleSummaryDto })
  vehicle!: AppointmentVehicleSummaryDto;

  @ApiProperty({ type: () => AppointmentServiceTypeSummaryDto })
  serviceType!: AppointmentServiceTypeSummaryDto;

  @ApiProperty({ type: () => AppointmentBaySummaryDto })
  serviceBay!: AppointmentBaySummaryDto;

  @ApiProperty({ type: () => AppointmentTechnicianSummaryDto })
  technician!: AppointmentTechnicianSummaryDto;

  @ApiProperty()
  createdAt!: string;
}
