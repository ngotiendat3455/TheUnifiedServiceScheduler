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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { BookingService } from './booking.service';
import {
  AppointmentResponseDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  ListAppointmentsQueryDto,
} from './dto/appointment.dto';

@ApiTags('Availability & Appointments')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly bookingService: BookingService) {}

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
}
