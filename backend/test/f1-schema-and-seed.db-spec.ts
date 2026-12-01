import {
  AppointmentStatus,
  BayDailyStatus,
  PrismaClient,
  RosterAttendanceStatus,
} from '@prisma/client';
import { Pool } from 'pg';
import { syncRollingHorizon } from '../src/database/roster-generator';
import {
  DEALERSHIP_CODES,
  DEMO_EMAILS,
  SERVICE_TYPE_CODES,
} from '../src/database/seed-constants';

interface PgDatabaseError extends Error {
  code?: string;
  constraint?: string;
}

describe('Feature F1 — PostgreSQL Schema, Physical Invariants & Seed Data (AC1–AC6)', () => {
  let prisma: PrismaClient;
  let pgPool: Pool;
  const createdAppointmentIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });
  });

  afterEach(async () => {
    if (createdAppointmentIds.length > 0) {
      await prisma.appointment.deleteMany({
        where: { id: { in: [...createdAppointmentIds] } },
      });
      createdAppointmentIds.length = 0;
    }
  });

  afterAll(async () => {
    await pgPool.end();
    await prisma.$disconnect();
  });

  async function loadQ7AndQ1Fixtures() {
    const [q7, q1, minh, thao, maintMajor] = await Promise.all([
      prisma.dealership.findUniqueOrThrow({
        where: { code: DEALERSHIP_CODES.HCM_Q7 },
        include: {
          serviceBays: { orderBy: { bayCode: 'asc' } },
          technicians: { orderBy: { employeeCode: 'asc' } },
        },
      }),
      prisma.dealership.findUniqueOrThrow({
        where: { code: DEALERSHIP_CODES.HCM_Q1 },
        include: {
          serviceBays: { orderBy: { bayCode: 'asc' } },
          technicians: { orderBy: { employeeCode: 'asc' } },
        },
      }),
      prisma.user.findUniqueOrThrow({
        where: { email: DEMO_EMAILS.CUSTOMER_MINH },
        include: { vehicles: { orderBy: { vin: 'asc' } } },
      }),
      prisma.user.findUniqueOrThrow({
        where: { email: DEMO_EMAILS.CUSTOMER_THAO },
        include: { vehicles: true },
      }),
      prisma.serviceType.findUniqueOrThrow({
        where: { code: SERVICE_TYPE_CODES.MAINT_MAJOR_40K },
      }),
    ]);

    return { q7, q1, minh, thao, maintMajor };
  }

  it('AC1 — creates all 15 physical tables, extensions, 6 services, 10 RAG guides, and 60-day rolling schedules', async () => {
    const extRes = await pgPool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname IN ('pgcrypto', 'btree_gist', 'vector') ORDER BY extname ASC`,
    );
    expect(extRes.rows.map((r) => r.extname)).toEqual(['btree_gist', 'pgcrypto', 'vector']);

    const expectedTables = [
      'appointments',
      'bay_daily_schedules',
      'chat_messages',
      'chat_sessions',
      'dealership_holidays',
      'dealerships',
      'rag_document_chunks',
      'resource_blocks',
      'service_bays',
      'service_guidelines',
      'service_types',
      'technician_daily_rosters',
      'technicians',
      'users',
      'vehicles',
    ];

    const tableRes = await pgPool.query<{ tablename: string }>(
      `SELECT tablename
       FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
       ORDER BY tablename ASC`,
    );
    expect(tableRes.rows.map((r) => r.tablename)).toEqual(expectedTables);

    const [
      dealershipCount,
      bayCount,
      techCount,
      serviceTypeCount,
      guidelineCount,
      chunkCount,
      bayScheduleCount,
      techRosterCount,
      holidayBayCount,
      sundayOffTechCount,
    ] = await Promise.all([
      prisma.dealership.count(),
      prisma.serviceBay.count(),
      prisma.technician.count(),
      prisma.serviceType.count(),
      prisma.serviceGuideline.count(),
      prisma.ragDocumentChunk.count(),
      prisma.bayDailySchedule.count(),
      prisma.technicianDailyRoster.count(),
      prisma.bayDailySchedule.count({
        where: { bayStatus: BayDailyStatus.CLOSED_HOLIDAY },
      }),
      prisma.technicianDailyRoster.count({
        where: {
          attendanceStatus: RosterAttendanceStatus.OFF,
          absenceReason: 'Weekly rest day',
        },
      }),
    ]);

    expect(dealershipCount).toBe(2);
    expect(bayCount).toBe(5); // 3 in Q7 + 2 in Q1
    expect(techCount).toBe(6); // 4 in Q7 + 2 in Q1
    expect(serviceTypeCount).toBe(6);
    expect(guidelineCount).toBe(10);
    expect(chunkCount).toBe(30); // 10 guides * 3 structured ## sections
    expect(bayScheduleCount).toBeGreaterThanOrEqual(5 * 60);
    expect(techRosterCount).toBeGreaterThanOrEqual(6 * 60);
    expect(holidayBayCount).toBeGreaterThan(0);
    expect(sundayOffTechCount).toBeGreaterThan(0);

    // Verify full-text tsvector generated column works on seeded Vietnamese/English RAG chunks
    const ftsMatch = await pgPool.query<{ guide_id: string }>(
      `SELECT sg.guide_id
       FROM rag_document_chunks c
       JOIN service_guidelines sg ON sg.id = c.guideline_id
       WHERE c.search_vector @@ plainto_tsquery('simple', 'EV_HIGH_VOLTAGE')
       ORDER BY c.chunk_index ASC`,
    );
    expect(ftsMatch.rows.some((r) => r.guide_id === 'SG-05')).toBe(true);
  });

  it('AC2 — rejects overlapping active appointments on same ServiceBay OR same Technician with PostgreSQL 23P01', async () => {
    const { q7, minh, thao, maintMajor } = await loadQ7AndQ1Fixtures();
    const bay1 = q7.serviceBays[0];
    const bay2 = q7.serviceBays[1];
    const tech1 = q7.technicians[0];
    const tech2 = q7.technicians[1];
    const minhVehicle = minh.vehicles[0];
    const thaoVehicle = thao.vehicles[0];

    // Insert primary booking: 2027-02-10 09:00–11:00 ICT (02:00–04:00 UTC) on Bay #1 + Tech #1
    const firstAppt = await prisma.appointment.create({
      data: {
        bookingReference: 'KLP-TEST-AC2-01',
        dealershipId: q7.id,
        customerId: minh.id,
        vehicleId: minhVehicle.id,
        serviceBayId: bay1.id,
        technicianId: tech1.id,
        serviceTypeId: maintMajor.id,
        startTime: new Date('2027-02-10T02:00:00.000Z'),
        endTime: new Date('2027-02-10T04:00:00.000Z'),
        status: AppointmentStatus.CONFIRMED,
      },
    });
    createdAppointmentIds.push(firstAppt.id);

    // 1. Overlapping ServiceBay (10:00–12:00 ICT = 03:00–05:00 UTC) on same Bay #1 (different Technician)
    let bayOverlapErr: PgDatabaseError | null = null;
    try {
      await pgPool.query(
        `INSERT INTO appointments (
          booking_reference, dealership_id, customer_id, vehicle_id,
          service_bay_id, technician_id, service_type_id, start_time, end_time, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CONFIRMED')`,
        [
          'KLP-TEST-AC2-BAY',
          q7.id,
          thao.id,
          thaoVehicle.id,
          bay1.id,
          tech2.id,
          maintMajor.id,
          '2027-02-10T03:00:00.000Z',
          '2027-02-10T05:00:00.000Z',
        ],
      );
    } catch (err: unknown) {
      bayOverlapErr = err as PgDatabaseError;
    }
    expect(bayOverlapErr).not.toBeNull();
    expect(bayOverlapErr?.code).toBe('23P01');
    expect(bayOverlapErr?.constraint).toBe('excl_no_bay_double_booking');

    // 2. Overlapping Technician (10:00–12:00 ICT = 03:00–05:00 UTC) on same Tech #1 (different Bay)
    let techOverlapErr: PgDatabaseError | null = null;
    try {
      await pgPool.query(
        `INSERT INTO appointments (
          booking_reference, dealership_id, customer_id, vehicle_id,
          service_bay_id, technician_id, service_type_id, start_time, end_time, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'AWAITING_REASSIGNMENT')`,
        [
          'KLP-TEST-AC2-TECH',
          q7.id,
          thao.id,
          thaoVehicle.id,
          bay2.id,
          tech1.id,
          maintMajor.id,
          '2027-02-10T03:00:00.000Z',
          '2027-02-10T05:00:00.000Z',
        ],
      );
    } catch (err: unknown) {
      techOverlapErr = err as PgDatabaseError;
    }
    expect(techOverlapErr).not.toBeNull();
    expect(techOverlapErr?.code).toBe('23P01');
    expect(techOverlapErr?.constraint).toBe('excl_no_tech_double_booking');
  });

  it('AC3 — allows back-to-back bookings (09:00–11:00 and 11:00–13:00) on the same Bay and Technician via [) half-open range', async () => {
    const { q7, minh, thao, maintMajor } = await loadQ7AndQ1Fixtures();
    const bay1 = q7.serviceBays[0];
    const tech1 = q7.technicians[0];

    const slot1 = await prisma.appointment.create({
      data: {
        bookingReference: 'KLP-TEST-AC3-01',
        dealershipId: q7.id,
        customerId: minh.id,
        vehicleId: minh.vehicles[0].id,
        serviceBayId: bay1.id,
        technicianId: tech1.id,
        serviceTypeId: maintMajor.id,
        startTime: new Date('2027-02-11T02:00:00.000Z'), // 09:00 ICT
        endTime: new Date('2027-02-11T04:00:00.000Z'), // 11:00 ICT
        status: AppointmentStatus.CONFIRMED,
      },
    });
    createdAppointmentIds.push(slot1.id);

    const slot2 = await prisma.appointment.create({
      data: {
        bookingReference: 'KLP-TEST-AC3-02',
        dealershipId: q7.id,
        customerId: thao.id,
        vehicleId: thao.vehicles[0].id,
        serviceBayId: bay1.id,
        technicianId: tech1.id,
        serviceTypeId: maintMajor.id,
        startTime: new Date('2027-02-11T04:00:00.000Z'), // 11:00 ICT
        endTime: new Date('2027-02-11T06:00:00.000Z'), // 13:00 ICT
        status: AppointmentStatus.CONFIRMED,
      },
    });
    createdAppointmentIds.push(slot2.id);

    expect(slot1.status).toBe(AppointmentStatus.CONFIRMED);
    expect(slot2.status).toBe(AppointmentStatus.CONFIRMED);
  });

  it('AC4 — releases ServiceBay & Technician immediately upon CANCELLED transition (Invariant #7)', async () => {
    const { q7, minh, thao, maintMajor } = await loadQ7AndQ1Fixtures();
    const bay1 = q7.serviceBays[0];
    const tech1 = q7.technicians[0];

    const original = await prisma.appointment.create({
      data: {
        bookingReference: 'KLP-TEST-AC4-ORIG',
        dealershipId: q7.id,
        customerId: minh.id,
        vehicleId: minh.vehicles[0].id,
        serviceBayId: bay1.id,
        technicianId: tech1.id,
        serviceTypeId: maintMajor.id,
        startTime: new Date('2027-02-12T02:00:00.000Z'),
        endTime: new Date('2027-02-12T04:00:00.000Z'),
        status: AppointmentStatus.CONFIRMED,
      },
    });
    createdAppointmentIds.push(original.id);

    await prisma.appointment.update({
      where: { id: original.id },
      data: {
        status: AppointmentStatus.CANCELLED,
        cancelledReason: 'Customer called receptionist to cancel',
        cancelledAt: new Date(),
      },
    });

    const replacementBooking = await prisma.appointment.create({
      data: {
        bookingReference: 'KLP-TEST-AC4-NEW',
        dealershipId: q7.id,
        customerId: thao.id,
        vehicleId: thao.vehicles[0].id,
        serviceBayId: bay1.id,
        technicianId: tech1.id,
        serviceTypeId: maintMajor.id,
        startTime: new Date('2027-02-12T02:00:00.000Z'),
        endTime: new Date('2027-02-12T04:00:00.000Z'),
        status: AppointmentStatus.CONFIRMED,
      },
    });
    createdAppointmentIds.push(replacementBooking.id);

    expect(replacementBooking.status).toBe(AppointmentStatus.CONFIRMED);
  });

  it('AC5 — rejects Cross-Dealership Bay/Tech and Wrong-Customer Vehicle with PostgreSQL Foreign Key 23503 (Invariant #5)', async () => {
    const { q7, q1, minh, thao, maintMajor } = await loadQ7AndQ1Fixtures();

    // Case A: Booking at Q7 but passing Q1's ServiceBay
    let crossBayErr: PgDatabaseError | null = null;
    try {
      await pgPool.query(
        `INSERT INTO appointments (
          booking_reference, dealership_id, customer_id, vehicle_id,
          service_bay_id, technician_id, service_type_id, start_time, end_time, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CONFIRMED')`,
        [
          'KLP-TEST-AC5-BAY',
          q7.id,
          minh.id,
          minh.vehicles[0].id,
          q1.serviceBays[0].id, // belongs to Q1!
          q7.technicians[0].id,
          maintMajor.id,
          '2027-02-13T02:00:00.000Z',
          '2027-02-13T04:00:00.000Z',
        ],
      );
    } catch (err: unknown) {
      crossBayErr = err as PgDatabaseError;
    }
    expect(crossBayErr?.code).toBe('23503');
    expect(crossBayErr?.constraint).toBe('fk_appointment_bay_dealership');

    // Case B: Booking at Q7 but passing Q1's Technician
    let crossTechErr: PgDatabaseError | null = null;
    try {
      await pgPool.query(
        `INSERT INTO appointments (
          booking_reference, dealership_id, customer_id, vehicle_id,
          service_bay_id, technician_id, service_type_id, start_time, end_time, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CONFIRMED')`,
        [
          'KLP-TEST-AC5-TECH',
          q7.id,
          minh.id,
          minh.vehicles[0].id,
          q7.serviceBays[0].id,
          q1.technicians[0].id, // belongs to Q1!
          maintMajor.id,
          '2027-02-13T02:00:00.000Z',
          '2027-02-13T04:00:00.000Z',
        ],
      );
    } catch (err: unknown) {
      crossTechErr = err as PgDatabaseError;
    }
    expect(crossTechErr?.code).toBe('23503');
    expect(crossTechErr?.constraint).toBe('fk_appointment_tech_dealership');

    // Case C: Booking for Customer Minh using Customer Thao's Vehicle
    let wrongOwnerErr: PgDatabaseError | null = null;
    try {
      await pgPool.query(
        `INSERT INTO appointments (
          booking_reference, dealership_id, customer_id, vehicle_id,
          service_bay_id, technician_id, service_type_id, start_time, end_time, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CONFIRMED')`,
        [
          'KLP-TEST-AC5-VEH',
          q7.id,
          minh.id,
          thao.vehicles[0].id, // owned by Thao, NOT Minh!
          q7.serviceBays[0].id,
          q7.technicians[0].id,
          maintMajor.id,
          '2027-02-13T02:00:00.000Z',
          '2027-02-13T04:00:00.000Z',
        ],
      );
    } catch (err: unknown) {
      wrongOwnerErr = err as PgDatabaseError;
    }
    expect(wrongOwnerErr?.code).toBe('23503');
    expect(wrongOwnerErr?.constraint).toBe('fk_appointment_vehicle_owner');
  });

  it('AC6 — runs 60-day rolling roster sync idempotently without overwriting SICK_LEAVE or MAINTENANCE overrides', async () => {
    const sampleBaySchedule = await prisma.bayDailySchedule.findFirstOrThrow({
      where: { bayStatus: BayDailyStatus.OPEN },
      orderBy: { workDate: 'asc' },
    });
    const sampleTechRoster = await prisma.technicianDailyRoster.findFirstOrThrow({
      where: { attendanceStatus: RosterAttendanceStatus.SCHEDULED },
      orderBy: { workDate: 'asc' },
    });

    const originalBayStatus = sampleBaySchedule.bayStatus;
    const originalBayNotes = sampleBaySchedule.notes;
    const originalTechStatus = sampleTechRoster.attendanceStatus;
    const originalTechReason = sampleTechRoster.absenceReason;

    try {
      await prisma.bayDailySchedule.update({
        where: { id: sampleBaySchedule.id },
        data: {
          bayStatus: BayDailyStatus.MAINTENANCE,
          notes: 'Hydraulic lift inspection override',
        },
      });
      await prisma.technicianDailyRoster.update({
        where: { id: sampleTechRoster.id },
        data: {
          attendanceStatus: RosterAttendanceStatus.SICK_LEAVE,
          absenceReason: 'Fever medical leave override',
        },
      });

      const refNow = new Date();
      const firstRun = await syncRollingHorizon(prisma, {
        horizonDays: 60,
        referenceDate: refNow,
      });
      const secondRun = await syncRollingHorizon(prisma, {
        horizonDays: 60,
        referenceDate: refNow,
      });

      expect(firstRun.baySchedulesInserted).toBeGreaterThanOrEqual(0);
      expect(firstRun.technicianRostersInserted).toBeGreaterThanOrEqual(0);
      expect(secondRun.baySchedulesInserted).toBe(0);
      expect(secondRun.technicianRostersInserted).toBe(0);

      const [reloadedBay, reloadedTech] = await Promise.all([
        prisma.bayDailySchedule.findUniqueOrThrow({ where: { id: sampleBaySchedule.id } }),
        prisma.technicianDailyRoster.findUniqueOrThrow({ where: { id: sampleTechRoster.id } }),
      ]);

      expect(reloadedBay.bayStatus).toBe(BayDailyStatus.MAINTENANCE);
      expect(reloadedBay.notes).toBe('Hydraulic lift inspection override');
      expect(reloadedTech.attendanceStatus).toBe(RosterAttendanceStatus.SICK_LEAVE);
      expect(reloadedTech.absenceReason).toBe('Fever medical leave override');
    } finally {
      // Restore original seeded state cleanly
      await prisma.bayDailySchedule.update({
        where: { id: sampleBaySchedule.id },
        data: { bayStatus: originalBayStatus, notes: originalBayNotes },
      });
      await prisma.technicianDailyRoster.update({
        where: { id: sampleTechRoster.id },
        data: {
          attendanceStatus: originalTechStatus,
          absenceReason: originalTechReason,
        },
      });
    }
  });
});
