import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedRequest } from '../auth/interfaces/jwt-payload.interface';
import { AvailabilityService } from './availability.service';
import {
  AvailabilityResponseDto,
  CheckAvailabilityQueryDto,
} from './dto/availability.dto';

@ApiTags('Availability & Appointments')
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary:
      'Check continuous real-time slot availability across open ServiceBays and qualified Technicians',
  })
  @ApiResponse({ status: 200, type: AvailabilityResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid date horizon or incompatible powertrain' })
  @ApiResponse({ status: 404, description: 'Dealership, serviceType, or vehicle not found' })
  async getAvailability(
    @Query() query: CheckAvailabilityQueryDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<AvailabilityResponseDto> {
    return this.availabilityService.checkAvailability(query, req.user);
  }
}
