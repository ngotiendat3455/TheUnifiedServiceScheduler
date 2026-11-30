import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { AppointmentLifecycleService } from './appointment-lifecycle.service';
import { BookingService } from './booking.service';
import {
  AppointmentResponseDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  ListAppointmentsQueryDto,
} from './dto/appointment.dto';
import {
  ManualReassignDto,
  ReplacementOptionsResponseDto,
  RescheduleAppointmentDto,
  UpdateAppointmentStatusDto,
} from './dto/appointment-lifecycle.dto';

@ApiTags('Availability & Appointments')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(
    private readonly bookingService: BookingService,
    private readonly lifecycleService: AppointmentLifecycleService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a CONFIRMED appointment atomically (ordered SELECT FOR UPDATE locks + Skill Conservation)',
  })
  @ApiResponse({ status: 201, type: AppointmentResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid window, horizon, or powertrain mismatch' })
  @ApiResponse({ status: 403, description: 'Cross-customer or cross-dealership violation' })
  @ApiResponse({ status: 409, description: 'No bay or qualified technician available' })
  async createAppointment(
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateAppointmentDto,
  ): Promise<AppointmentResponseDto> {
    return this.bookingService.createAppointment(currentUser, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List appointments (auto-scoped to customerId for CUSTOMER or dealershipId for STAFF)',
  })
  @ApiResponse({ status: 200, type: [AppointmentResponseDto] })
  async listAppointments(
    @CurrentUser() currentUser: JwtPayload,
    @Query() query: ListAppointmentsQueryDto,
  ): Promise<AppointmentResponseDto[]> {
    return this.bookingService.listAppointments(currentUser, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get appointment details by UUID with strict ownership/branch check' })
  @ApiResponse({ status: 200, type: AppointmentResponseDto })
  @ApiResponse({ status: 403, description: 'Forbidden cross-customer or cross-dealership access' })
  @ApiResponse({ status: 404, description: 'Appointment not found' })
  async getAppointment(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AppointmentResponseDto> {
    return this.bookingService.getAppointmentById(currentUser, id);
  }

  @Patch(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel appointment and release ServiceBay & Technician immediately (Invariant #7)',
  })
  @ApiResponse({ status: 200, type: AppointmentResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  @ApiResponse({ status: 403, description: 'Forbidden cross-customer or cross-dealership access' })
  async cancelAppointment(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAppointmentDto,
  ): Promise<AppointmentResponseDto> {
    return this.bookingService.cancelAppointment(currentUser, id, dto);
  }

  @Get(':id/replacement-options')
  @Roles(UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'List qualified on-duty Technicians and open ServiceBays available for manual reassignment',
  })
  @ApiResponse({ status: 200, type: ReplacementOptionsResponseDto })
  async getReplacementOptions(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ReplacementOptionsResponseDto> {
    return this.lifecycleService.getReplacementOptions(currentUser, id);
  }

  @Post(':id/reassign')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'Manually reassign Technician and/or ServiceBay and restore status to CONFIRMED (3-Pillar Gate)',
  })
  @ApiResponse({ status: 200, type: AppointmentResponseDto })
  @ApiResponse({ status: 400, description: 'SKILL_MISMATCH or invalid state' })
  @ApiResponse({ status: 409, description: 'RESOURCE_UNAVAILABLE' })
  async manualReassign(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManualReassignDto,
  ): Promise<AppointmentResponseDto> {
    return this.lifecycleService.manualReassign(currentUser, id, dto);
  }

  @Post(':id/reschedule')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Reschedule appointment to a new start time with atomic bay/technician allocation',
  })
  @ApiResponse({ status: 200, type: AppointmentResponseDto })
  @ApiResponse({ status: 409, description: 'No bay or qualified technician at new window' })
  async rescheduleAppointment(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleAppointmentDto,
  ): Promise<AppointmentResponseDto> {
    return this.lifecycleService.rescheduleAppointment(currentUser, id, dto);
  }

  @Patch(':id/verify-arrival')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary: 'Mark 1-hour pre-arrival check as VERIFIED (only allowed when status === CONFIRMED)',
  })
  @ApiResponse({ status: 200, type: AppointmentResponseDto })
  async verifyArrival(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AppointmentResponseDto> {
    return this.lifecycleService.verifyPreArrival(currentUser, id);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'Advance workshop appointment status (CONFIRMED -> IN_PROGRESS -> COMPLETED; blocks AWAITING_REASSIGNMENT)',
  })
  @ApiResponse({ status: 200, type: AppointmentResponseDto })
  @ApiResponse({ status: 400, description: 'APPOINTMENT_AWAITING_REASSIGNMENT or invalid transition' })
  async updateStatus(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAppointmentStatusDto,
  ): Promise<AppointmentResponseDto> {
    return this.lifecycleService.transitionWorkshopStatus(currentUser, id, dto);
  }
}
