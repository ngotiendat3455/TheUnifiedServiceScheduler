import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PowertrainType, UserRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum DemoPersona {
  CUSTOMER_MINH = 'CUSTOMER_MINH',
  ADVISOR_LAN = 'ADVISOR_LAN',
  MANAGER_HUNG = 'MANAGER_HUNG',
}

export class InitialVehicleDto {
  @ApiProperty({ example: '1HGCM82633A999999', description: '17-character Vehicle Identification Number' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(17, 17)
  vin!: string;

  @ApiProperty({ example: '51K-123.45', description: 'Vehicle license plate' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(4, 20)
  licensePlate!: string;

  @ApiProperty({ example: 'Honda' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 64)
  make!: string;

  @ApiProperty({ example: 'Civic RS' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 64)
  model!: string;

  @ApiProperty({ example: 2025 })
  @IsInt()
  @Min(1980)
  @Max(2100)
  year!: number;

  @ApiProperty({ enum: PowertrainType, example: PowertrainType.ICE })
  @IsEnum(PowertrainType)
  powertrain!: PowertrainType;

  @ApiPropertyOptional({ example: 12000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  currentMileageKm?: number;
}

export class RegisterDto {
  @ApiProperty({ example: 'khachhang.moi@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: 'StrongPass@123', minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @ApiProperty({ example: 'Lê Quốc Bảo', minLength: 2, maxLength: 150 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 150)
  fullName!: string;

  @ApiProperty({ example: '0909112233', minLength: 9, maxLength: 20 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(9, 20)
  @Matches(/^[0-9+\-\s()]+$/, { message: 'phone must contain valid telephone characters' })
  phone!: string;

  @ApiPropertyOptional({ type: () => InitialVehicleDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InitialVehicleDto)
  initialVehicle?: InitialVehicleDto;
}

export class LoginDto {
  @ApiProperty({ example: 'minh.nguyen@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: 'Password@123' })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password!: string;
}

export class DemoLoginDto {
  @ApiProperty({ enum: DemoPersona, example: DemoPersona.CUSTOMER_MINH })
  @IsEnum(DemoPersona)
  persona!: DemoPersona;
}

export class UserVehicleSummaryDto {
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

  @ApiProperty()
  currentMileageKm!: number;
}

export class UserDealershipSummaryDto {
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

export class UserProfileDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty()
  phone!: string;

  @ApiProperty({ enum: UserRole })
  role!: UserRole;

  @ApiPropertyOptional({ nullable: true })
  dealershipId!: string | null;

  @ApiPropertyOptional({ type: () => [UserVehicleSummaryDto] })
  vehicles?: UserVehicleSummaryDto[];

  @ApiPropertyOptional({ type: () => UserDealershipSummaryDto, nullable: true })
  dealership?: UserDealershipSummaryDto | null;

  @ApiProperty()
  createdAt!: string;
}

export class AuthSessionResponseDto {
  @ApiProperty({ type: () => UserProfileDto })
  user!: UserProfileDto;

  @ApiProperty({
    description:
      'Signed JWT (also set automatically as HttpOnly Cookie for browser requests; provided in JSON for Swagger/cURL Bearer usage)',
  })
  accessToken!: string;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;
}
