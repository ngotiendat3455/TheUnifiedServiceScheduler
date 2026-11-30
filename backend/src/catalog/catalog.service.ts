import { HttpStatus, Injectable } from '@nestjs/common';
import { PowertrainType, Prisma, UserRole } from '@prisma/client';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { DomainException } from '../common/errors/domain.exception';
import { formatTimeColumnValue } from '../common/time/timezone.util';
import { PrismaService } from '../database/prisma.service';
import {
  CreateVehicleDto,
  DealershipResponseDto,
  ServiceTypeResponseDto,
  VehicleResponseDto,
} from './dto/catalog.dto';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listActiveDealerships(): Promise<DealershipResponseDto[]> {
    const dealerships = await this.prisma.dealership.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });

    return dealerships.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      address: d.address,
      timezone: d.timezone,
      defaultOpenTime: formatTimeColumnValue(d.defaultOpenTime).slice(0, 5),
      defaultCloseTime: formatTimeColumnValue(d.defaultCloseTime).slice(0, 5),
      slotStepMinutes: d.slotStepMinutes,
    }));
  }

  async listActiveServiceTypes(powertrain?: PowertrainType): Promise<ServiceTypeResponseDto[]> {
    const serviceTypes = await this.prisma.serviceType.findMany({
      where: {
        isActive: true,
        ...(powertrain ? { compatiblePowertrains: { has: powertrain } } : {}),
      },
      orderBy: [{ durationMinutes: 'asc' }, { code: 'asc' }],
    });

    return serviceTypes.map((st) => ({
      id: st.id,
      code: st.code,
      name: st.name,
      description: st.description,
      durationMinutes: st.durationMinutes,
      requiredSkill: st.requiredSkill,
      compatiblePowertrains: st.compatiblePowertrains,
      estimatedPriceVnd: Number(st.estimatedPriceVnd),
    }));
  }

  async listMyVehicles(customerId: string): Promise<VehicleResponseDto[]> {
    const vehicles = await this.prisma.vehicle.findMany({
      where: { customerId },
      orderBy: { createdAt: 'asc' },
    });

    return vehicles.map((v) => ({
      id: v.id,
      customerId: v.customerId,
      vin: v.vin,
      licensePlate: v.licensePlate,
      make: v.make,
      model: v.model,
      year: v.year,
      powertrain: v.powertrain,
      currentMileageKm: v.currentMileageKm,
    }));
  }

  async createVehicle(
    currentUser: JwtPayload,
    dto: CreateVehicleDto,
  ): Promise<VehicleResponseDto> {
    let targetCustomerId: string;

    if (currentUser.role === UserRole.CUSTOMER) {
      if (dto.customerId && dto.customerId !== currentUser.sub) {
        throw new DomainException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_RESOURCE_OWNERSHIP',
          'Customers can only register vehicles under their own account.',
        );
      }
      targetCustomerId = currentUser.sub;
    } else {
      if (!dto.customerId) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'customerId is required when workshop staff registers a vehicle on behalf of a customer.',
        );
      }
      const targetUser = await this.prisma.user.findUnique({
        where: { id: dto.customerId },
        select: { id: true, role: true },
      });
      if (!targetUser || targetUser.role !== UserRole.CUSTOMER) {
        throw new DomainException(
          HttpStatus.NOT_FOUND,
          'ENTITY_NOT_FOUND',
          `Customer "${dto.customerId}" was not found.`,
        );
      }
      targetCustomerId = targetUser.id;
    }

    try {
      const created = await this.prisma.vehicle.create({
        data: {
          customerId: targetCustomerId,
          vin: dto.vin,
          licensePlate: dto.licensePlate,
          make: dto.make,
          model: dto.model,
          year: dto.year,
          powertrain: dto.powertrain,
          currentMileageKm: dto.currentMileageKm ?? 0,
        },
      });

      return {
        id: created.id,
        customerId: created.customerId,
        vin: created.vin,
        licensePlate: created.licensePlate,
        make: created.make,
        model: created.model,
        year: created.year,
        powertrain: created.powertrain,
        currentMileageKm: created.currentMileageKm,
      };
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainException(
          HttpStatus.CONFLICT,
          'VEHICLE_ALREADY_EXISTS',
          'A vehicle with this VIN or license plate already exists.',
        );
      }
      throw error;
    }
  }
}
