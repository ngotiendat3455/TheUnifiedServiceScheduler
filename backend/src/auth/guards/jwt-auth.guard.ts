import { ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { DomainException } from '../../common/errors/domain.exception';
import { AppEnv } from '../../config/env.schema';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedRequest, JwtPayload } from '../interfaces/jwt-payload.interface';
import { createDualJwtExtractor } from '../strategies/dual-jwt.extractor';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly dualExtractor: ReturnType<typeof createDualJwtExtractor>;

  constructor(
    private readonly reflector: Reflector,
    configService: ConfigService<AppEnv, true>,
  ) {
    super();
    const cookieName = configService.get('AUTH_COOKIE_NAME', { infer: true });
    this.dualExtractor = createDualJwtExtractor(cookieName);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const hasToken = this.dualExtractor(request) !== null;

    if (isPublic && !hasToken) {
      return true;
    }

    if (isPublic && hasToken) {
      try {
        await super.canActivate(context);
      } catch {
        // On @Public() routes (e.g. /auth/logout or public /availability), ignore expired/invalid tokens
      }
      return true;
    }

    return (await super.canActivate(context)) as boolean;
  }

  override handleRequest<TUser = JwtPayload>(
    err: unknown,
    user: TUser | false,
    _info: unknown,
    context: ExecutionContext,
  ): TUser {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (err || !user) {
      if (isPublic) {
        return undefined as TUser;
      }
      if (err instanceof DomainException) {
        throw err;
      }
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Valid authentication credentials are required.',
      );
    }

    return user;
  }
}
