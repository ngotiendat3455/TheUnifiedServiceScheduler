import {
  BayScheduleWindow,
  intervalsOverlap,
  OccupiedInterval,
  selectOptimalBayAndTechnician,
  sweepContinuousAvailableSlots,
  TechRosterWindow,
} from './interval-allocation.engine';

describe('interval-allocation.engine', () => {
  const openMs = Date.parse('2026-12-05T01:00:00.000Z'); // 08:00 ICT
  const closeMs = Date.parse('2026-12-05T10:00:00.000Z'); // 17:00 ICT

  const bay1: BayScheduleWindow = {
    serviceBayId: 'bay-1',
    bayCode: 'BAY_01',
    bayName: 'Bay #1',
    openTimeMs: openMs,
    closeTimeMs: closeMs,
  };

  const techGeneralBasic: TechRosterWindow = {
    technicianId: '00000000-0000-0000-0000-000000000002',
    employeeCode: 'TECH_Q7_01',
    fullName: 'Trần Văn Bình',
    skillsCount: 1, // GENERAL_MAINTENANCE only
    shiftStartMs: openMs,
    shiftEndMs: closeMs,
  };

  const techEvSpecialist: TechRosterWindow = {
    technicianId: '00000000-0000-0000-0000-000000000001',
    employeeCode: 'TECH_Q7_04',
    fullName: 'Nguyễn Minh Tuấn',
    skillsCount: 3, // GENERAL_MAINTENANCE + DIAGNOSTICS + EV_HIGH_VOLTAGE
    shiftStartMs: openMs,
    shiftEndMs: closeMs,
  };

  it('treats adjacent half-open intervals [09:00, 11:00) and [11:00, 13:00) as non-overlapping', () => {
    const nineAm = Date.parse('2026-12-05T02:00:00.000Z');
    const elevenAm = Date.parse('2026-12-05T04:00:00.000Z');
    const onePm = Date.parse('2026-12-05T06:00:00.000Z');

    expect(intervalsOverlap(nineAm, elevenAm, elevenAm, onePm)).toBe(false);
    expect(intervalsOverlap(nineAm, elevenAm, nineAm + 60 * 60_000, onePm)).toBe(true);
  });

  it('excludes mid-slot busy windows (Invariant #3) and closing-time overflows', () => {
    // Tech is busy 10:00–11:00 ICT (03:00–04:00 UTC)
    const occupied: OccupiedInterval[] = [
      {
        serviceBayId: null,
        technicianId: techGeneralBasic.technicianId,
        startTimeMs: Date.parse('2026-12-05T03:00:00.000Z'),
        endTimeMs: Date.parse('2026-12-05T04:00:00.000Z'),
      },
    ];

    const slots = sweepContinuousAvailableSlots({
      timezone: 'Asia/Ho_Chi_Minh',
      durationMinutes: 120,
      slotStepMinutes: 30,
      minStartMs: 0,
      openBays: [bay1],
      qualifiedTechs: [techGeneralBasic],
      occupiedIntervals: occupied,
    });

    const localStarts = slots.map((s) => s.localStartTime);

    // 08:00–10:00 is free (adjacent to 10:00), 11:00–13:00 is free (adjacent to 11:00)
    expect(localStarts).toContain('08:00');
    expect(localStarts).toContain('11:00');

    // 08:30 (08:30–10:30), 09:00 (09:00–11:00), 09:30 (09:30–11:30), 10:00, 10:30 MUST be excluded!
    expect(localStarts).not.toContain('08:30');
    expect(localStarts).not.toContain('09:00');
    expect(localStarts).not.toContain('09:30');
    expect(localStarts).not.toContain('10:00');
    expect(localStarts).not.toContain('10:30');

    // Last valid 120-min start before 17:00 close is 15:00; 15:30 & 16:00 must be excluded
    expect(localStarts).toContain('15:00');
    expect(localStarts).not.toContain('15:30');
    expect(localStarts).not.toContain('16:00');
  });

  it('prioritizes Skill Conservation (assigns 1-skill tech before 3-skill EV specialist)', () => {
    const decision = selectOptimalBayAndTechnician({
      startTimeMs: Date.parse('2026-12-05T02:00:00.000Z'),
      endTimeMs: Date.parse('2026-12-05T04:00:00.000Z'),
      openBays: [bay1],
      // Even when EV specialist has smaller UUID and appears first in input array:
      qualifiedTechs: [techEvSpecialist, techGeneralBasic],
      activeAppointments: [],
      activeBlocks: [],
    });

    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.selectedTechnician.fullName).toBe('Trần Văn Bình');
    }
  });

  it('breaks equal-skill ties using Least-Loaded booked minutes on that date', () => {
    const techEqualSkillB: TechRosterWindow = {
      technicianId: 'tech-b',
      employeeCode: 'TECH_B',
      fullName: 'Tech B',
      skillsCount: 1,
      shiftStartMs: openMs,
      shiftEndMs: closeMs,
    };

    const existingMorningAppt: OccupiedInterval = {
      serviceBayId: bay1.serviceBayId,
      technicianId: techGeneralBasic.technicianId,
      startTimeMs: Date.parse('2026-12-05T01:00:00.000Z'), // 08:00–09:00 (60m load on Bình)
      endTimeMs: Date.parse('2026-12-05T02:00:00.000Z'),
    };

    const decision = selectOptimalBayAndTechnician({
      startTimeMs: Date.parse('2026-12-05T04:00:00.000Z'), // 11:00–13:00
      endTimeMs: Date.parse('2026-12-05T06:00:00.000Z'),
      openBays: [bay1],
      qualifiedTechs: [techGeneralBasic, techEqualSkillB],
      activeAppointments: [existingMorningAppt],
      activeBlocks: [],
    });

    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.selectedTechnician.technicianId).toBe('tech-b');
    }
  });
});
