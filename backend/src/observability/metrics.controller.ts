import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { MetricsService, MetricsSnapshot } from './metrics.service';

@ApiTags('Observability & Metrics')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary:
      'Expose operational booking attempt counters, DB transaction lock durations, and AI latency/cache telemetry',
  })
  @ApiResponse({ status: 200, description: 'Live observability metrics snapshot' })
  getMetrics(): MetricsSnapshot {
    return this.metricsService.getSnapshot();
  }
}
