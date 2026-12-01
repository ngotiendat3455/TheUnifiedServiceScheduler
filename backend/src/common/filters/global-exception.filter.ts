import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { DomainErrorCode, DomainException } from '../errors/domain.exception';

interface HttpExceptionPayload {
  message?: string | string[];
  errorCode?: DomainErrorCode;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const correlationId = request.header('x-correlation-id');
    if (correlationId && !response.getHeader('x-correlation-id')) {
      response.setHeader('x-correlation-id', correlationId);
    }

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode: DomainErrorCode = 'INTERNAL_ERROR';
    let message: string | string[] = 'An unexpected internal error occurred.';

    if (exception instanceof DomainException) {
      status = exception.getStatus();
      errorCode = exception.errorCode;
      message = exception.message;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const rawResponse = exception.getResponse();
      const parsed: HttpExceptionPayload =
        typeof rawResponse === 'object' && rawResponse !== null
          ? (rawResponse as HttpExceptionPayload)
          : { message: String(rawResponse) };

      message = parsed.message ?? exception.message;
      errorCode = parsed.errorCode ?? this.mapStatusToDefaultCode(status);
    } else {
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      statusCode: status,
      errorCode,
      message,
      timestamp: new Date().toISOString(),
      path: request.originalUrl ?? request.url,
    });
  }

  private mapStatusToDefaultCode(status: number): DomainErrorCode {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_ERROR';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN_ROLE';
      case HttpStatus.NOT_FOUND:
        return 'ENTITY_NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'SLOT_CONFLICT';
      default:
        return 'INTERNAL_ERROR';
    }
  }
}
