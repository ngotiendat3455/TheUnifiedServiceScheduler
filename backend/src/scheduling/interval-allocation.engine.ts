import { formatLocalTimeHHMM } from '../common/time/timezone.util';

export interface BayScheduleWindow {
  serviceBayId: string;
  bayCode: string;
  bayName: string;
  openTimeMs: number;
  closeTimeMs: number;
}

export interface TechRosterWindow {
  technicianId: string;
  employeeCode: string;
  fullName: string;
  skillsCount: number;
  shiftStartMs: number;
  shiftEndMs: number;
}

export interface OccupiedInterval {
  serviceBayId: string | null;
  technicianId: string | null;
  startTimeMs: number;
  endTimeMs: number;
}

export interface ContinuousSweepInput {
  timezone: string;
  durationMinutes: number;
  slotStepMinutes: number;
  minStartMs: number;
  openBays: readonly BayScheduleWindow[];
  qualifiedTechs: readonly TechRosterWindow[];
  occupiedIntervals: readonly OccupiedInterval[];
}

export interface ComputedSlotWindow {
  startTime: string;
  endTime: string;
  localStartTime: string;
  localEndTime: string;
  availableBaysCount: number;
  availableTechniciansCount: number;
}

export interface AllocationRankingInput {
  startTimeMs: number;
  endTimeMs: number;
  openBays: readonly BayScheduleWindow[];
  qualifiedTechs: readonly TechRosterWindow[];
  activeAppointments: readonly OccupiedInterval[];
  activeBlocks: readonly OccupiedInterval[];
}

export type AllocationDecision =
  | {
      ok: true;
      selectedBay: BayScheduleWindow;
      selectedTechnician: TechRosterWindow;
    }
  | {
      ok: false;
      failureCode: 'NO_SERVICE_BAY_AVAILABLE' | 'NO_QUALIFIED_TECHNICIAN_AVAILABLE';
    };

/**
 * Half-open interval overlap check: `[aStart, aEnd)` intersects `[bStart, bEnd)`
 * if and only if `aStart < bEnd && aEnd > bStart`.
 * Adjacent intervals (`[09:00, 11:00)` and `[11:00, 13:00)`) return `false`.
 */
export function intervalsOverlap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
): boolean {
  return aStartMs < bEndMs && aEndMs > bStartMs;
}

function isBayContinuouslyFree(
  bay: BayScheduleWindow,
  startMs: number,
  endMs: number,
  occupied: readonly OccupiedInterval[],
): boolean {
  if (bay.openTimeMs > startMs || bay.closeTimeMs < endMs) {
    return false;
  }
  for (const item of occupied) {
    if (
      item.serviceBayId === bay.serviceBayId &&
      intervalsOverlap(startMs, endMs, item.startTimeMs, item.endTimeMs)
    ) {
      return false;
    }
  }
  return true;
}

function isTechContinuouslyFree(
  tech: TechRosterWindow,
  startMs: number,
  endMs: number,
  occupied: readonly OccupiedInterval[],
): boolean {
  if (tech.shiftStartMs > startMs || tech.shiftEndMs < endMs) {
    return false;
  }
  for (const item of occupied) {
    if (
      item.technicianId === tech.technicianId &&
      intervalsOverlap(startMs, endMs, item.startTimeMs, item.endTimeMs)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Sweeps candidate start times across the day at `slotStepMinutes` increments and emits
 * only windows where >= 1 ServiceBay AND >= 1 qualified Technician are continuously free.
 */
export function sweepContinuousAvailableSlots(
  input: ContinuousSweepInput,
): ComputedSlotWindow[] {
  if (input.openBays.length === 0 || input.qualifiedTechs.length === 0) {
    return [];
  }

  const durationMs = input.durationMinutes * 60_000;
  const stepMs = input.slotStepMinutes * 60_000;

  let earliestOpenMs = input.openBays[0].openTimeMs;
  let latestCloseMs = input.openBays[0].closeTimeMs;
  for (const bay of input.openBays) {
    if (bay.openTimeMs < earliestOpenMs) earliestOpenMs = bay.openTimeMs;
    if (bay.closeTimeMs > latestCloseMs) latestCloseMs = bay.closeTimeMs;
  }

  const results: ComputedSlotWindow[] = [];

  for (
    let slotStartMs = earliestOpenMs;
    slotStartMs + durationMs <= latestCloseMs;
    slotStartMs += stepMs
  ) {
    if (slotStartMs < input.minStartMs) {
      continue;
    }

    const slotEndMs = slotStartMs + durationMs;

    let freeBaysCount = 0;
    for (const bay of input.openBays) {
      if (isBayContinuouslyFree(bay, slotStartMs, slotEndMs, input.occupiedIntervals)) {
        freeBaysCount += 1;
      }
    }
    if (freeBaysCount === 0) {
      continue;
    }

    let freeTechsCount = 0;
    for (const tech of input.qualifiedTechs) {
      if (isTechContinuouslyFree(tech, slotStartMs, slotEndMs, input.occupiedIntervals)) {
        freeTechsCount += 1;
      }
    }
    if (freeTechsCount === 0) {
      continue;
    }

    const startInstant = new Date(slotStartMs);
    const endInstant = new Date(slotEndMs);

    results.push({
      startTime: startInstant.toISOString(),
      endTime: endInstant.toISOString(),
      localStartTime: formatLocalTimeHHMM(startInstant, input.timezone),
      localEndTime: formatLocalTimeHHMM(endInstant, input.timezone),
      availableBaysCount: freeBaysCount,
      availableTechniciansCount: freeTechsCount,
    });
  }

  return results;
}

function sumBookedMinutesForBay(
  serviceBayId: string,
  appointments: readonly OccupiedInterval[],
): number {
  let totalMs = 0;
  for (const appt of appointments) {
    if (appt.serviceBayId === serviceBayId) {
      totalMs += appt.endTimeMs - appt.startTimeMs;
    }
  }
  return Math.round(totalMs / 60_000);
}

function sumBookedMinutesForTech(
  technicianId: string,
  appointments: readonly OccupiedInterval[],
): number {
  let totalMs = 0;
  for (const appt of appointments) {
    if (appt.technicianId === technicianId) {
      totalMs += appt.endTimeMs - appt.startTimeMs;
    }
  }
  return Math.round(totalMs / 60_000);
}

/**
 * Selects the optimal (ServiceBay, Technician) pair inside an ACID transaction:
 * - Bay strategy: Balanced Utilization (`bookedMinutes ASC` -> `bayCode ASC`).
 * - Technician strategy: Skill Conservation (`skillsCount ASC` -> `bookedMinutes ASC` -> `technicianId ASC`).
 */
export function selectOptimalBayAndTechnician(
  input: AllocationRankingInput,
): AllocationDecision {
  const combinedOccupied: OccupiedInterval[] = [
    ...input.activeAppointments,
    ...input.activeBlocks,
  ];

  const freeBays = input.openBays.filter((bay) =>
    isBayContinuouslyFree(bay, input.startTimeMs, input.endTimeMs, combinedOccupied),
  );
  if (freeBays.length === 0) {
    return { ok: false, failureCode: 'NO_SERVICE_BAY_AVAILABLE' };
  }

  const freeTechs = input.qualifiedTechs.filter((tech) =>
    isTechContinuouslyFree(tech, input.startTimeMs, input.endTimeMs, combinedOccupied),
  );
  if (freeTechs.length === 0) {
    return { ok: false, failureCode: 'NO_QUALIFIED_TECHNICIAN_AVAILABLE' };
  }

  const rankedBays = [...freeBays].sort((a, b) => {
    const loadDiff =
      sumBookedMinutesForBay(a.serviceBayId, input.activeAppointments) -
      sumBookedMinutesForBay(b.serviceBayId, input.activeAppointments);
    if (loadDiff !== 0) return loadDiff;
    return a.bayCode.localeCompare(b.bayCode);
  });

  const rankedTechs = [...freeTechs].sort((a, b) => {
    // 1. Skill Conservation: technician with fewer rare secondary skills first
    const skillDiff = a.skillsCount - b.skillsCount;
    if (skillDiff !== 0) return skillDiff;

    // 2. Least-Loaded: fewer booked minutes on that date first
    const loadDiff =
      sumBookedMinutesForTech(a.technicianId, input.activeAppointments) -
      sumBookedMinutesForTech(b.technicianId, input.activeAppointments);
    if (loadDiff !== 0) return loadDiff;

    // 3. Deterministic tie-breaker
    return a.technicianId.localeCompare(b.technicianId);
  });

  return {
    ok: true,
    selectedBay: rankedBays[0],
    selectedTechnician: rankedTechs[0],
  };
}
