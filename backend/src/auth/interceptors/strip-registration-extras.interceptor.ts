import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';

const ALLOWED_REGISTER_KEYS = new Set([
  'email',
  'password',
  'fullName',
  'phone',
  'initialVehicle',
]);

/**
 * Runs before the global `ValidationPipe` (`forbidNonWhitelisted: true`) on `POST /auth/register`
 * so any injected privilege-escalation fields (e.g. `role`, `dealershipId`, `isAdmin`) are silently
 * stripped while `AuthService.register` enforces `role = CUSTOMER` and `dealershipId = null`.
 */
@Injectable()
export class StripRegistrationExtrasInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.body && typeof request.body === 'object' && !Array.isArray(request.body)) {
      const sanitized: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(request.body as Record<string, unknown>)) {
        if (ALLOWED_REGISTER_KEYS.has(key)) {
          sanitized[key] = value;
        }
      }
      request.body = sanitized;
    }
    return next.handle();
  }
}
