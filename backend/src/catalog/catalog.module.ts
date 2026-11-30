import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { DealershipsController } from './dealerships.controller';
import { ServiceTypesController } from './service-types.controller';
import { VehiclesController } from './vehicles.controller';

@Module({
  controllers: [DealershipsController, ServiceTypesController, VehiclesController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
