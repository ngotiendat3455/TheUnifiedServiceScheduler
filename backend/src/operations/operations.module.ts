import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OperationsController } from './operations.controller';
import { OperationsService } from './operations.service';
import { RollingRosterScheduler } from './rolling-roster.scheduler';

@Module({
  imports: [AuthModule],
  controllers: [OperationsController],
  providers: [OperationsService, RollingRosterScheduler],
  exports: [OperationsService, RollingRosterScheduler],
})
export class OperationsModule {}
