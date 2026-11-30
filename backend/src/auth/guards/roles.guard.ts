import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { DomainException } from '../../common/errors/domain.exception';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedRequest } from '../interfaces/jwt-payload.interface';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const currentUser = request.user;

    if (!currentUser) {
      throw new DomainException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Authentication required.',
      );
    }

    if (!requiredRoles.includes(currentUser.role)) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        `Role "${currentUser.role}" is not permitted to perform this operation.`,
      );
    }

    return true;
  }
}
