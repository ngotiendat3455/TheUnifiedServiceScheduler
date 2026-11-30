import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { PrismaService } from '../database/prisma.service';

export interface HealthStatusResponse {
  status: 'ok';
  database: 'connected';
  timestamp: string;
}

@ApiTags('System Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Check API and PostgreSQL liveness without exposing secrets' })
  @ApiResponse({ status: 200, description: 'Service and PostgreSQL are healthy' })
  async checkHealth(): Promise<HealthStatusResponse> {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    };
  }
}
