import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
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
import { CatalogService } from './catalog.service';
import { CreateVehicleDto, VehicleResponseDto } from './dto/catalog.dto';

@ApiTags('Master Catalog & Vehicles')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('my')
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: 'List vehicles owned by the authenticated customer' })
  @ApiResponse({ status: 200, type: [VehicleResponseDto] })
  async listMyVehicles(@CurrentUser() currentUser: JwtPayload): Promise<VehicleResponseDto[]> {
    return this.catalogService.listMyVehicles(currentUser.sub);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.CUSTOMER, UserRole.SERVICE_ADVISOR, UserRole.WORKSHOP_MANAGER)
  @ApiOperation({ summary: 'Add a new vehicle for the customer (duplicate VIN/plate returns 409)' })
  @ApiResponse({ status: 201, type: VehicleResponseDto })
  @ApiResponse({ status: 409, description: 'VIN or license plate already exists' })
  async createVehicle(
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: CreateVehicleDto,
  ): Promise<VehicleResponseDto> {
    return this.catalogService.createVehicle(currentUser, dto);
  }
}
