import { HttpStatus, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { DomainException } from '../common/errors/domain.exception';
import { PrismaService } from '../database/prisma.service';
import { JwtPayload } from './interfaces/jwt-payload.interface';

export interface VerifiedVehicleAccess {
  id: string;
  customerId: string;
  vin: string;
  licensePlate: string;
  make: string;
  model: string;
  year: number;
  powertrain: string;
  currentMileageKm: number;
}

@Injectable()
export class AccessControlService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Enforces strict branch isolation (`dealership_id = currentUser.dealershipId`)
   * for `SERVICE_ADVISOR` and `WORKSHOP_MANAGER`. Rejects `CUSTOMER` or staff from another branch.
   */
  assertDealershipScope(currentUser: JwtPayload, targetDealershipId: string): void {
    if (currentUser.role === UserRole.CUSTOMER || !currentUser.dealershipId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_ROLE',
        'Workshop staff credentials are required to access dealership operations.',
      );
    }

    if (currentUser.dealershipId !== targetDealershipId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_DEALERSHIP_SCOPE',
        'Cross-dealership operational access is forbidden.',
      );
    }
  }

  /**
   * Enforces Anti-IDOR ownership on customer-owned resources:
   * - `CUSTOMER` may only act on resources where `resourceCustomerId === currentUser.sub`.
   * - `SERVICE_ADVISOR` and `WORKSHOP_MANAGER` may assist customers within dealership workflows.
   */
  assertCustomerOwnershipOrStaff(currentUser: JwtPayload, resourceCustomerId: string): void {
    if (currentUser.role === UserRole.CUSTOMER && currentUser.sub !== resourceCustomerId) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN_RESOURCE_OWNERSHIP',
        'You are not authorized to access or modify another customer’s resource.',
      );
    }
  }

  /**
   * Loads a vehicle and enforces Anti-IDOR customer ownership if caller is a `CUSTOMER`.
   */
  async verifyVehicleOwnership(
    currentUser: JwtPayload,
    vehicleId: string,
  ): Promise<VerifiedVehicleAccess> {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        id: true,
        customerId: true,
        vin: true,
        licensePlate: true,
        make: true,
        model: true,
        year: true,
        powertrain: true,
        currentMileageKm: true,
      },
    });

    if (!vehicle) {
      throw new DomainException(
        HttpStatus.NOT_FOUND,
        'ENTITY_NOT_FOUND',
        `Vehicle "${vehicleId}" was not found.`,
      );
    }

    this.assertCustomerOwnershipOrStaff(currentUser, vehicle.customerId);
    return vehicle;
  }
}
