import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { UserRole } from '@prisma/client';
import { Strategy } from 'passport-jwt';
import { DomainException } from '../../common/errors/domain.exception';
import { AppEnv } from '../../config/env.schema';
import { JwtPayload } from '../interfaces/jwt-payload.interface';
import { createDualJwtExtractor } from './dual-jwt.extractor';

const VALID_ROLES = new Set<string>(Object.values(UserRole));

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(configService: ConfigService<AppEnv, true>) {
    const cookieName = configService.get('AUTH_COOKIE_NAME', { infer: true });
    const jwtSecret = configService.get('JWT_SECRET', { infer: true });

    super({
      jwtFromRequest: createDualJwtExtractor(cookieName),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  validate(payload: JwtPayload): JwtPayload {
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      !VALID_ROLES.has(payload.role)
    ) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Invalid authentication token payload.',
      );
    }

    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      dealershipId: payload.dealershipId ?? null,
      iat: payload.iat,
      exp: payload.exp,
    };
  }
}
