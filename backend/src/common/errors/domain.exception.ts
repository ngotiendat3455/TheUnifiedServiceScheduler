import { HttpException, HttpStatus } from '@nestjs/common';

export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN_ROLE'
  | 'FORBIDDEN_DEALERSHIP_SCOPE'
  | 'FORBIDDEN_RESOURCE_OWNERSHIP'
  | 'DEMO_SWITCH_DISABLED'
  | 'EMAIL_ALREADY_EXISTS'
  | 'VEHICLE_ALREADY_EXISTS'
  | 'ENTITY_NOT_FOUND'
  | 'SLOT_CONFLICT'
  | 'NO_QUALIFIED_TECHNICIAN_AVAILABLE'
  | 'NO_SERVICE_BAY_AVAILABLE'
  | 'INVALID_TIME_WINDOW'
  | 'OUTSIDE_OPERATING_HOURS'
  | 'OUTSIDE_BOOKING_HORIZON'
  | 'INCOMPATIBLE_VEHICLE_POWERTRAIN'
  | 'VEHICLE_CUSTOMER_MISMATCH'
  | 'SKILL_MISMATCH'
  | 'RESOURCE_UNAVAILABLE'
  | 'APPOINTMENT_AWAITING_REASSIGNMENT'
  | 'HAS_ACTIVE_APPOINTMENTS'
  | 'RATE_LIMIT_EXCEEDED'
  | 'INVALID_STATUS_TRANSITION'
  | 'INTERNAL_ERROR';

export class DomainException extends HttpException {
  public readonly errorCode: DomainErrorCode;

  constructor(status: HttpStatus, errorCode: DomainErrorCode, message: string) {
    super(
      {
        statusCode: status,
        errorCode,
        message,
      },
      status,
    );
    this.errorCode = errorCode;
  }
}
