import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PowertrainType, SkillCode } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

export class DealershipResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'HCM_Q7' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  address!: string;

  @ApiProperty({ example: 'Asia/Ho_Chi_Minh' })
  timezone!: string;

  @ApiProperty({ example: '08:00' })
  defaultOpenTime!: string;

  @ApiProperty({ example: '17:00' })
  defaultCloseTime!: string;

  @ApiProperty({ example: 30 })
  slotStepMinutes!: number;
}

export class ServiceTypeQueryDto {
  @ApiPropertyOptional({ enum: PowertrainType, description: 'Filter compatible service packages by powertrain' })
  @IsOptional()
  @IsEnum(PowertrainType)
  powertrain?: PowertrainType;
}

export class ServiceTypeResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'MAINT_MAJOR_40K' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ example: 120 })
  durationMinutes!: number;

  @ApiProperty({ enum: SkillCode })
  requiredSkill!: SkillCode;

  @ApiProperty({ enum: PowertrainType, isArray: true })
  compatiblePowertrains!: PowertrainType[];

  @ApiProperty({ example: 3850000 })
  estimatedPriceVnd!: number;
}

export class CreateVehicleDto {
  @ApiProperty({ example: '1HGCM82633A555666', minLength: 17, maxLength: 17 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(17, 17)
  vin!: string;

  @ApiProperty({ example: '51K-555.66' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(4, 20)
  licensePlate!: string;

  @ApiProperty({ example: 'Mazda' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 64)
  make!: string;

  @ApiProperty({ example: 'CX-5' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 64)
  model!: string;

  @ApiProperty({ example: 2024 })
  @IsInt()
  @Min(1980)
  @Max(2100)
  year!: number;

  @ApiProperty({ enum: PowertrainType, example: PowertrainType.ICE })
  @IsEnum(PowertrainType)
  powertrain!: PowertrainType;

  @ApiPropertyOptional({ example: 18500, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  currentMileageKm?: number;

  @ApiPropertyOptional({
    description: 'Target customer UUID (only used when workshop STAFF registers a vehicle on behalf of a customer)',
  })
  @IsOptional()
  @IsUUID()
  customerId?: string;
}

export class VehicleResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  customerId!: string;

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

  @ApiProperty()
  currentMileageKm!: number;
}
