import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CatalogService } from './catalog.service';
import { DealershipResponseDto } from './dto/catalog.dto';

@ApiTags('Master Catalog & Vehicles')
@Controller('dealerships')
export class DealershipsController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List active service dealerships and default operating hours' })
  @ApiResponse({ status: 200, type: [DealershipResponseDto] })
  async listDealerships(): Promise<DealershipResponseDto[]> {
    return this.catalogService.listActiveDealerships();
  }
}
