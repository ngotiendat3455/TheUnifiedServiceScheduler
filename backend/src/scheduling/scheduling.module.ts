import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AppointmentsController } from './appointments.controller';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { BookingService } from './booking.service';

@Module({
  imports: [AuthModule],
  controllers: [AvailabilityController, AppointmentsController],
  providers: [AvailabilityService, BookingService],
  exports: [AvailabilityService, BookingService],
})
export class SchedulingModule {}
