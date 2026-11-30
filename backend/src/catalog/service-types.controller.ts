import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CatalogService } from './catalog.service';
import { ServiceTypeQueryDto, ServiceTypeResponseDto } from './dto/catalog.dto';

@ApiTags('Master Catalog & Vehicles')
@Controller('service-types')
export class ServiceTypesController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'List standardized workshop service packages (optional powertrain filter)',
  })
  @ApiResponse({ status: 200, type: [ServiceTypeResponseDto] })
  async listServiceTypes(
    @Query() query: ServiceTypeQueryDto,
  ): Promise<ServiceTypeResponseDto[]> {
    return this.catalogService.listActiveServiceTypes(query.powertrain);
  }
}
