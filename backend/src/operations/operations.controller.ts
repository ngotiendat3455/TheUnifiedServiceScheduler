import {
  Body,
  Controller,
  Delete,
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
import { RollingRosterSyncResult } from '../database/roster-generator';
import {
  CreateDealershipHolidayDto,
  CreateResourceBlockDto,
  CreateResourceBlockResponseDto,
  DailyDashboardQueryDto,
  DailyDashboardResponseDto,
  ResourceBlockItemDto,
  UpdateBayScheduleDto,
  UpdateTechnicianActiveDto,
  UpdateTechnicianRosterDto,
} from './dto/operations.dto';
import { OperationsService } from './operations.service';
import { RollingRosterScheduler } from './rolling-roster.scheduler';

@ApiTags('Workshop Operations & Rolling Scheduler')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller('operations')
export class OperationsController {
  constructor(
    private readonly operationsService: OperationsService,
    private readonly rollingRosterScheduler: RollingRosterScheduler,
  ) {}

  @Get('dashboard/daily')
  @Roles(UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'Get aggregated Daily Workshop Operations Board (KPIs, Bay/Tech Gantt rows, Pre-Arrival & Reassignment queues)',
  })
  @ApiResponse({ status: 200, type: DailyDashboardResponseDto })
  async getDailyDashboard(
    @CurrentUser() currentUser: JwtPayload,
    @Query() query: DailyDashboardQueryDto,
  ): Promise<DailyDashboardResponseDto> {
    return this.operationsService.getDailyDashboard(currentUser, query);
  }

  @Post('resource-blocks')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'Create intraday Block Time on a ServiceBay or Technician and downgrade overlapping CONFIRMED bookings',
  })
  @ApiResponse({ status: 201, type: CreateResourceBlockResponseDto })
  async createResourceBlock(
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateResourceBlockDto,
  ): Promise<CreateResourceBlockResponseDto> {
    return this.operationsService.createResourceBlock(currentUser, dto);
  }

  @Delete('resource-blocks/:id')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({ summary: 'Deactivate an intraday Block Time and reopen slot capacity' })
  @ApiResponse({ status: 200, type: ResourceBlockItemDto })
  async deactivateResourceBlock(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ResourceBlockItemDto> {
    return this.operationsService.deactivateResourceBlock(currentUser, id);
  }

  @Patch('rosters/technicians/:rosterId')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'Update daily technician attendance (e.g. SICK_LEAVE / OFF) and downgrade affected CONFIRMED bookings',
  })
  async updateTechnicianRoster(
    @CurrentUser() currentUser: JwtPayload,
    @Param('rosterId', ParseUUIDPipe) rosterId: string,
    @Body() dto: UpdateTechnicianRosterDto,
  ) {
    return this.operationsService.updateTechnicianRoster(currentUser, rosterId, dto);
  }

  @Patch('technicians/:id/active')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary: 'Toggle technician active status and downgrade upcoming CONFIRMED bookings if deactivated',
  })
  async updateTechnicianActive(
    @CurrentUser() currentUser: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTechnicianActiveDto,
  ) {
    return this.operationsService.updateTechnicianActive(currentUser, id, dto);
  }

  @Patch('schedules/bays/:scheduleId')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary: 'Update daily ServiceBay status (OPEN / MAINTENANCE) and downgrade affected CONFIRMED bookings',
  })
  async updateBaySchedule(
    @CurrentUser() currentUser: JwtPayload,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Body() dto: UpdateBayScheduleDto,
  ) {
    return this.operationsService.updateBaySchedule(currentUser, scheduleId, dto);
  }

  @Post('holidays')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary:
      'Register dealership holiday (rejects with 409 HAS_ACTIVE_APPOINTMENTS if active bookings exist on that date)',
  })
  async createHoliday(
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateDealershipHolidayDto,
  ) {
    return this.operationsService.addDealershipHoliday(currentUser, dto);
  }

  @Post('rosters/sync')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiOperation({
    summary: 'Manually trigger non-destructive 60-day rolling schedule & roster synchronization',
  })
  async triggerRollingSync(
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<RollingRosterSyncResult> {
    return this.rollingRosterScheduler.runRollingSync(currentUser.dealershipId ?? undefined);
  }
}
