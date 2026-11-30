import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AppointmentLifecycleService } from './appointment-lifecycle.service';
import { AppointmentsController } from './appointments.controller';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { BookingService } from './booking.service';

@Module({
  imports: [AuthModule],
  controllers: [AvailabilityController, AppointmentsController],
  providers: [AvailabilityService, BookingService, AppointmentLifecycleService],
  exports: [AvailabilityService, BookingService, AppointmentLifecycleService],
})
export class SchedulingModule {}
