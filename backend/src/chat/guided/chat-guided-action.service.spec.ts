import { PowertrainType, SkillCode } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ChatTurnExecutionContext } from '../interfaces/chat.interfaces';
import { ChatToolExecutorService } from '../tools/chat-tool-executor.service';
import { ChatGuidedActionService } from './chat-guided-action.service';

function makeContext(overrides: Partial<ChatTurnExecutionContext> = {}): ChatTurnExecutionContext {
  return {
    sessionId: 'sess-1',
    bedrockSessionId: 'bds-1',
    bedrockMemoryId: null,
    currentTurnNumber: 2,
    currentUser: {
      sub: 'user-1',
      email: 'minh.nguyen@example.com',
      role: 'CUSTOMER',
      dealershipId: null,
    },
    rawUserMessage: 'Chọn gói Bảo dưỡng 40k',
    escapedUserMessage: 'Chọn gói Bảo dưỡng 40k',
    wrappedXmlUserMessage: '<customer_message>Chọn gói Bảo dưỡng 40k</customer_message>',
    todayLocalDate: '2026-12-01',
    customerVehicles: [
      {
        id: 'veh-ev',
        vin: 'VF8001',
        licensePlate: '51K-999.99',
        make: 'VinFast',
        model: 'VF8',
        year: 2024,
        powertrain: PowertrainType.EV,
        currentMileageKm: 12000,
      },
    ],
    dealerships: [
      {
        id: 'dl-q7',
        code: 'HCM_Q7',
        name: 'Keyloop District 7',
        timezone: 'Asia/Ho_Chi_Minh',
      },
    ],
    preferredDealershipCode: 'HCM_Q7',
    selectedVehicleId: 'veh-ev',
    rollingState: {},
    pendingProposal: null,
    ...overrides,
  };
}

describe('ChatGuidedActionService', () => {
  it('filters Guided Service Menu options strictly by vehicle powertrain', async () => {
    const findManyMock = jest.fn().mockResolvedValue([
      {
        code: 'EV_HV_BATTERY_DIAG',
        name: 'EV High-Voltage Battery Diagnostics',
        description: 'Inspect HV pack and charger',
        durationMinutes: 90,
        requiredSkill: SkillCode.EV_HIGH_VOLTAGE,
      },
    ]);

    const prisma = {
      serviceType: { findMany: findManyMock },
    } as unknown as PrismaService;
    const toolExecutor = {} as unknown as ChatToolExecutorService;

    const service = new ChatGuidedActionService(prisma, toolExecutor);
    const ctx = makeContext();
    const card = await service.buildGuidedServiceMenuCard({
      vehicle: ctx.customerVehicles[0],
      dealershipCode: 'HCM_Q7',
      dealershipName: 'Keyloop District 7',
    });

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, compatiblePowertrains: { has: PowertrainType.EV } },
      }),
    );
    expect(card.cardType).toBe('GUIDED_MENU');
    expect(card.guidedOptions).toHaveLength(1);
    expect(card.guidedOptions?.[0].code).toBe('EV_HV_BATTERY_DIAG');
  });

  it('executes SELECT_SERVICE deterministically at 0 LLM tokens and returns AWAITING_CONFIRMATION card', async () => {
    const prisma = { serviceType: { findMany: jest.fn() } } as unknown as PrismaService;
    const executeCheckSlotAvailability = jest.fn().mockResolvedValue({
      dealershipId: 'dl-q7',
      dealershipCode: 'HCM_Q7',
      dealershipName: 'Keyloop District 7',
      serviceTypeId: 'svc-ev',
      serviceCode: 'EV_HV_BATTERY_DIAG',
      serviceName: 'EV High-Voltage Battery Diagnostics',
      durationMinutes: 90,
      requiredSkill: SkillCode.EV_HIGH_VOLTAGE,
      date: '2026-12-03',
      availableSlots: [
        {
          date: '2026-12-03',
          startTime: '2026-12-03T02:00:00.000Z',
          endTime: '2026-12-03T03:30:00.000Z',
          localStartTime: '09:00',
          localEndTime: '10:30',
          availableBaysCount: 2,
          availableTechniciansCount: 1,
        },
      ],
      proposedSlot: {
        date: '2026-12-03',
        startTime: '2026-12-03T02:00:00.000Z',
        endTime: '2026-12-03T03:30:00.000Z',
        localStartTime: '09:00',
        localEndTime: '10:30',
        availableBaysCount: 2,
        availableTechniciansCount: 1,
      },
      pendingProposal: {
        proposalTurn: 2,
        dealershipId: 'dl-q7',
        dealershipCode: 'HCM_Q7',
        dealershipName: 'Keyloop District 7',
        vehicleId: 'veh-ev',
        vehicleLabel: 'VinFast VF8 (51K-999.99)',
        serviceTypeId: 'svc-ev',
        serviceCode: 'EV_HV_BATTERY_DIAG',
        serviceName: 'EV High-Voltage Battery Diagnostics',
        durationMinutes: 90,
        requiredSkill: SkillCode.EV_HIGH_VOLTAGE,
        date: '2026-12-03',
        startTimeIso: '2026-12-03T02:00:00.000Z',
        endTimeIso: '2026-12-03T03:30:00.000Z',
        localStartTime: '09:00',
        localEndTime: '10:30',
      },
    });
    const toolExecutor = {
      executeCheckSlotAvailability,
    } as unknown as ChatToolExecutorService;

    const service = new ChatGuidedActionService(prisma, toolExecutor);
    const res = await service.executeGuidedAction(
      makeContext(),
      {
        type: 'SELECT_SERVICE',
        serviceCode: 'EV_HV_BATTERY_DIAG',
        dealershipCode: 'HCM_Q7',
        date: '2026-12-03',
      },
      'BEDROCK_LIVE',
    );

    expect(executeCheckSlotAvailability).toHaveBeenCalledTimes(1);
    expect(res.groundingCard?.cardType).toBe('AWAITING_CONFIRMATION');
    expect(res.telemetry.providerMode).toBe('BEDROCK_LIVE');
    expect(res.telemetry.inputTokens).toBe(0);
    expect(res.telemetry.outputTokens).toBe(0);
    expect(res.trace[0]?.toolName).toBe('checkSlotAvailability');
  });

  it('still enforces Server-Side Two-Turn Confirmation Gate on CONFIRM_SLOT guidedAction', async () => {
    const prisma = { serviceType: { findMany: jest.fn() } } as unknown as PrismaService;
    const executeCreateConfirmedAppointment = jest.fn().mockResolvedValue({
      status: 'CONFIRMATION_REQUIRED',
      message: 'Server-Side Confirmation Gate blocked booking',
    });
    const toolExecutor = {
      executeCreateConfirmedAppointment,
    } as unknown as ChatToolExecutorService;

    const service = new ChatGuidedActionService(prisma, toolExecutor);
    const res = await service.executeGuidedAction(
      makeContext({
        currentTurnNumber: 1,
        pendingProposal: {
          proposalTurn: 1,
          dealershipId: 'dl-q7',
          dealershipCode: 'HCM_Q7',
          dealershipName: 'Keyloop District 7',
          vehicleId: 'veh-ev',
          vehicleLabel: 'VinFast VF8 (51K-999.99)',
          serviceTypeId: 'svc-ev',
          serviceCode: 'EV_HV_BATTERY_DIAG',
          serviceName: 'EV High-Voltage Battery Diagnostics',
          durationMinutes: 90,
          requiredSkill: SkillCode.EV_HIGH_VOLTAGE,
          date: '2026-12-03',
          startTimeIso: '2026-12-03T02:00:00.000Z',
          endTimeIso: '2026-12-03T03:30:00.000Z',
          localStartTime: '09:00',
          localEndTime: '10:30',
        },
      }),
      {
        type: 'CONFIRM_SLOT',
        dealershipCode: 'HCM_Q7',
        serviceCode: 'EV_HV_BATTERY_DIAG',
        vehicleId: 'veh-ev',
        startTimeIso: '2026-12-03T02:00:00.000Z',
      },
      'MOCK',
    );

    expect(executeCreateConfirmedAppointment).toHaveBeenCalledTimes(1);
    expect(res.confirmedAppointment).toBeNull();
    expect(res.trace[0]?.outcome).toBe('CONFIRMATION_REQUIRED');
  });
});
