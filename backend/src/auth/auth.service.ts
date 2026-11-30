import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { CookieOptions, Response } from 'express';
import { DomainException } from '../common/errors/domain.exception';
import { AppEnv } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import { DEMO_EMAILS } from '../database/seed-constants';
import {
  AuthSessionResponseDto,
  DemoLoginDto,
  DemoPersona,
  LoginDto,
  RegisterDto,
  UserProfileDto,
} from './dto/auth.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';

const BCRYPT_SALT_ROUNDS = 10;
// Precomputed bcrypt hash used for constant-time comparison when an email does not exist
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const COOKIE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const SAFE_VEHICLE_SELECT = {
  id: true,
  vin: true,
  licensePlate: true,
  make: true,
  model: true,
  year: true,
  powertrain: true,
  currentMileageKm: true,
} as const;

const SAFE_DEALERSHIP_SELECT = {
  id: true,
  code: true,
  name: true,
  address: true,
  timezone: true,
} as const;

type UserWithContext = Prisma.UserGetPayload<{
  select: {
    id: true;
    email: true;
    fullName: true;
    phone: true;
    role: true;
    dealershipId: true;
    createdAt: true;
    vehicles: { select: typeof SAFE_VEHICLE_SELECT };
    dealership: { select: typeof SAFE_DEALERSHIP_SELECT };
  };
}>;

const PERSONA_TO_EMAIL: Record<DemoPersona, string> = {
  [DemoPersona.CUSTOMER_MINH]: DEMO_EMAILS.CUSTOMER_MINH,
  [DemoPersona.ADVISOR_LAN]: DEMO_EMAILS.ADVISOR_LAN,
  [DemoPersona.MANAGER_HUNG]: DEMO_EMAILS.MANAGER_HUNG,
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async register(dto: RegisterDto): Promise<AuthSessionResponseDto> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);

    try {
      const createdUser = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            fullName: dto.fullName,
            phone: dto.phone,
            // Hardcoded security invariant: public registration NEVER grants staff roles or dealership scope
            role: UserRole.CUSTOMER,
            dealershipId: null,
          },
        });

        if (dto.initialVehicle) {
          await tx.vehicle.create({
            data: {
              customerId: user.id,
              vin: dto.initialVehicle.vin,
              licensePlate: dto.initialVehicle.licensePlate,
              make: dto.initialVehicle.make,
              model: dto.initialVehicle.model,
              year: dto.initialVehicle.year,
              powertrain: dto.initialVehicle.powertrain,
              currentMileageKm: dto.initialVehicle.currentMileageKm ?? 0,
            },
          });
        }

        return tx.user.findUniqueOrThrow({
          where: { id: user.id },
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            role: true,
            dealershipId: true,
            createdAt: true,
            vehicles: {
              select: SAFE_VEHICLE_SELECT,
              orderBy: { createdAt: 'asc' },
            },
            dealership: { select: SAFE_DEALERSHIP_SELECT },
          },
        });
      });

      return this.buildSessionResponse(createdUser);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = Array.isArray(error.meta?.target)
          ? error.meta.target.map(String).join(',')
          : String(error.meta?.target ?? '');

        if (target.includes('email')) {
          throw new DomainException(
            HttpStatus.CONFLICT,
            'EMAIL_ALREADY_EXISTS',
            'An account with this email address already exists.',
          );
        }

        throw new DomainException(
          HttpStatus.CONFLICT,
          'VEHICLE_ALREADY_EXISTS',
          'A vehicle with this VIN or license plate is already registered.',
        );
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthSessionResponseDto> {
    const userRecord = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        fullName: true,
        phone: true,
        role: true,
        dealershipId: true,
        createdAt: true,
        vehicles: {
          select: SAFE_VEHICLE_SELECT,
          orderBy: { createdAt: 'asc' },
        },
        dealership: { select: SAFE_DEALERSHIP_SELECT },
      },
    });

    const hashToCompare = userRecord?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const isPasswordValid = await bcrypt.compare(dto.password, hashToCompare);

    if (!userRecord || !isPasswordValid) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid email or password.',
      );
    }

    const { passwordHash: _omitted, ...safeUser } = userRecord;
    return this.buildSessionResponse(safeUser);
  }

  async demoLogin(dto: DemoLoginDto): Promise<AuthSessionResponseDto> {
    const isDemoSwitchEnabled = this.isDemoPersonaSwitchEnabled();
    if (!isDemoSwitchEnabled) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'DEMO_SWITCH_DISABLED',
        '1-Click Demo Persona Switch is disabled in this environment.',
      );
    }

    const targetEmail = PERSONA_TO_EMAIL[dto.persona];
    const seededUser = await this.prisma.user.findUnique({
      where: { email: targetEmail },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        dealershipId: true,
        createdAt: true,
        vehicles: {
          select: SAFE_VEHICLE_SELECT,
          orderBy: { createdAt: 'asc' },
        },
        dealership: { select: SAFE_DEALERSHIP_SELECT },
      },
    });

    if (!seededUser) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Seeded demo persona account "${targetEmail}" was not found. Please run db:seed.`,
      );
    }

    return this.buildSessionResponse(seededUser);
  }

  async getCurrentUserProfile(currentUser: JwtPayload): Promise<UserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: currentUser.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        dealershipId: true,
        createdAt: true,
        vehicles: {
          select: SAFE_VEHICLE_SELECT,
          orderBy: { createdAt: 'asc' },
        },
        dealership: { select: SAFE_DEALERSHIP_SELECT },
      },
    });

    if (!user) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authenticated user account no longer exists.',
      );
    }

    return this.toUserProfileDto(user);
  }

  attachAuthCookie(res: Response, accessToken: string): void {
    const cookieName = this.configService.get('AUTH_COOKIE_NAME', { infer: true });
    res.cookie(cookieName, accessToken, {
      ...this.baseCookieOptions(),
      maxAge: COOKIE_MAX_AGE_MS,
    });
  }

  clearAuthCookie(res: Response): void {
    const cookieName = this.configService.get('AUTH_COOKIE_NAME', { infer: true });
    res.clearCookie(cookieName, this.baseCookieOptions());
  }

  private baseCookieOptions(): CookieOptions {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    return {
      httpOnly: true,
      secure: nodeEnv === 'production',
      sameSite: 'lax',
      path: '/',
    };
  }

  private isDemoPersonaSwitchEnabled(): boolean {
    if (process.env.ENABLE_DEMO_PERSONA_SWITCH !== undefined) {
      return process.env.ENABLE_DEMO_PERSONA_SWITCH === 'true';
    }
    return this.configService.get('ENABLE_DEMO_PERSONA_SWITCH', { infer: true });
  }

  private buildSessionResponse(user: UserWithContext): AuthSessionResponseDto {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      dealershipId: user.dealershipId,
    };
    const accessToken = this.jwtService.sign(payload);
    return {
      user: this.toUserProfileDto(user),
      accessToken,
    };
  }

  private toUserProfileDto(user: UserWithContext): UserProfileDto {
    const base: UserProfileDto = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      dealershipId: user.dealershipId,
      createdAt: user.createdAt.toISOString(),
    };

    if (user.role === UserRole.CUSTOMER) {
      base.vehicles = user.vehicles;
    } else {
      base.dealership = user.dealership;
    }

    return base;
  }
}
