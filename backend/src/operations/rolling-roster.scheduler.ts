import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { AppEnv } from '../config/env.schema';
import { PrismaService } from '../database/prisma.service';
import {
  RollingRosterSyncResult,
  syncRollingHorizon,
} from '../database/roster-generator';

@Injectable()
export class RollingRosterScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(RollingRosterScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    await this.runRollingSync();
  }

  @Cron('0 5 0 * * *')
  async handleNightlyRollingSync(): Promise<void> {
    await this.runRollingSync();
  }

  async runRollingSync(dealershipId?: string): Promise<RollingRosterSyncResult> {
    const horizonDays = this.configService.get('ROLLING_ROSTER_HORIZON_DAYS', {
      infer: true,
    });
    const summary = await syncRollingHorizon(this.prisma, {
      horizonDays,
      dealershipId,
    });
    this.logger.log(
      JSON.stringify({
        event: 'rolling_roster_synced',
        ...summary,
      }),
    );
    return summary;
  }
}
