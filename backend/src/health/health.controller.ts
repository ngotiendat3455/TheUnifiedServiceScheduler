import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

export interface HealthStatusResponse {
  status: 'ok';
  database: 'connected';
  timestamp: string;
}

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async checkHealth(): Promise<HealthStatusResponse> {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    };
  }
}
