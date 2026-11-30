import { createParamDecorator, ExecutionContext, HttpStatus } from '@nestjs/common';
import { DomainException } from '../../common/errors/domain.exception';
import { AuthenticatedRequest, JwtPayload } from '../interfaces/jwt-payload.interface';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }
    return request.user;
  },
);
