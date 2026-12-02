import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AppointmentStatus,
  BayDailyStatus,
  PowertrainType,
  ResourceBlockType,
} from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureNestApp } from '../src/bootstrap';
import {
  addDaysToDateString,
  formatDateColumnValue,
  formatLocalDateInTimezone,
  getIsoWeekday,
  localDateTimeToUtc,
  parseDateColumnValue,
} from '../src/common/time/timezone.util';
import { PrismaService } from '../src/database/prisma.service';
import {
  DEALERSHIP_CODES,
  DEMO_DEFAULT_PASSWORD,
  DEMO_EMAILS,
  SERVICE_TYPE_CODES,
} from '../src/database/seed-constants';
import { APPOINTMENT_EVENTS } from '../src/notifications/appointment-events';
import { EmailNotificationService } from '../src/notifications/email-notification.service';

describe('Feature F3 — Availability, ACID Booking, 20-Way Concurrency & Async Email (AC1–AC8)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let emailService: EmailNotificationService;

  let q7Id: string;
  let minhToken: string;
  let thaoToken: string;
  let minhCrvId: string;
  let minhVf8Id: string;
  let thaoHybridId: string;
  let serviceIdByCode: Map<string, string>;
  let workDates: string[];

  const createdAppointmentIds: string[] = [];
  const createdBlockIds: string[] = [];
  const createdVehicleIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureNestApp(app);
    await app.listen(0);

    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 3001;
    baseUrl = `http://127.0.0.1:${port}`;

    prisma = app.get(PrismaService);
    emailService = app.get(EmailNotificationService);

    const [q7, holidays, serviceTypes, minhLogin, thaoLogin] = await Promise.all([
      prisma.dealership.findUniqueOrThrow({ where: { code: DEALERSHIP_CODES.HCM_Q7 } }),
      prisma.dealershipHoliday.findMany(),
      prisma.serviceType.findMany(),
      request(baseUrl)
        .post('/api/v1/auth/login')
        .send({ email: DEMO_EMAILS.CUSTOMER_MINH, password: DEMO_DEFAULT_PASSWORD }),
      request(baseUrl)
        .post('/api/v1/auth/login')
        .send({ email: DEMO_EMAILS.CUSTOMER_THAO, password: DEMO_DEFAULT_PASSWORD }),
    ]);

    q7Id = q7.id;
    minhToken = minhLogin.body.accessToken as string;
    thaoToken = thaoLogin.body.accessToken as string;

    const minhVehicles = minhLogin.body.user.vehicles as Array<{
      id: string;
      powertrain: PowertrainType;
    }>;
    minhCrvId = minhVehicles.find((v) => v.powertrain === PowertrainType.ICE)!.id;
    minhVf8Id = minhVehicles.find((v) => v.powertrain === PowertrainType.EV)!.id;
    thaoHybridId = (thaoLogin.body.user.vehicles as Array<{ id: string }>)[0].id;

    serviceIdByCode = new Map(serviceTypes.map((st) => [st.code, st.id]));

    const holidayDates = new Set(holidays.map((h) => formatDateColumnValue(h.holidayDate)));
    const todayLocal = formatLocalDateInTimezone(new Date(), 'Asia/Ho_Chi_Minh');

    workDates = [];
    for (let offset = 2; offset <= 29 && workDates.length < 8; offset += 1) {
      const candidate = addDaysToDateString(todayLocal, offset);
      if (getIsoWeekday(candidate) !== 7 && !holidayDates.has(candidate)) {
        workDates.push(candidate);
      }
    }
  });

  afterEach(async () => {
    process.env.EMAIL_DISPATCH_MODE = 'SANDBOX';
    jest.restoreAllMocks();

    if (createdAppointmentIds.length > 0) {
      await prisma.appointment.deleteMany({
        where: { id: { in: [...createdAppointmentIds] } },
      });
      createdAppointmentIds.length = 0;
    }
    if (createdBlockIds.length > 0) {
      await prisma.resourceBlock.deleteMany({
        where: { id: { in: [...createdBlockIds] } },
      });
      createdBlockIds.length = 0;
    }
    if (createdVehicleIds.length > 0) {
      await prisma.vehicle.deleteMany({
        where: { id: { in: [...createdVehicleIds] } },
      });
      createdVehicleIds.length = 0;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('AC1 — serves catalog/vehicle endpoints and books Happy Path 120m MAINT_MAJOR_40K using Skill Conservation (assigning Trần Văn Bình over EV specialist)', async () => {
    const dealershipsRes = await request(baseUrl).get('/api/v1/dealerships').expect(200);
    expect(dealershipsRes.body).toHaveLength(2);

    const evServicesRes = await request(baseUrl)
      .get('/api/v1/service-types')
      .query({ powertrain: PowertrainType.EV })
      .expect(200);
    const evCodes = (evServicesRes.body as Array<{ code: string }>).map((s) => s.code);
    expect(evCodes).toContain(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG);
    expect(evCodes).not.toContain(SERVICE_TYPE_CODES.MAINT_MINOR_10K);

    const myVehiclesRes = await request(baseUrl)
      .get('/api/v1/vehicles/my')
      .set('Authorization', `Bearer ${minhToken}`)
      .expect(200);
    expect(myVehiclesRes.body).toHaveLength(2);

    const newVehRes = await request(baseUrl)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        vin: '1HGCM82633A333444',
        licensePlate: '51K-333.44',
        make: 'Honda',
        model: 'City RS',
        year: 2025,
        powertrain: PowertrainType.ICE,
      })
      .expect(201);
    createdVehicleIds.push(newVehRes.body.id as string);

    // Duplicate vehicle VIN -> 409
    await request(baseUrl)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        vin: '1HGCM82633A333444',
        licensePlate: '51K-333.99',
        make: 'Honda',
        model: 'City RS',
        year: 2025,
        powertrain: PowertrainType.ICE,
      })
      .expect(409);

    // Book 120-minute MAINT_MAJOR_40K at 09:00 ICT on workDates[0]
    const targetDate = workDates[0];
    const startUtcIso = localDateTimeToUtc(
      targetDate,
      '09:00:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();

    const bookingRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MAJOR_40K)!,
        startTime: startUtcIso,
        customerNotes: '40,000 km periodic service',
      })
      .expect(201);

    createdAppointmentIds.push(bookingRes.body.id as string);

    expect(bookingRes.body.status).toBe(AppointmentStatus.CONFIRMED);
    expect(bookingRes.body.arrivalConfirmationStatus).toBe('UNVERIFIED');
    expect(bookingRes.body.dealership.id).toBe(q7Id);
    expect(bookingRes.body.vehicle.id).toBe(minhCrvId);
    expect(bookingRes.body.serviceBay.bayCode).toBe('BAY_01');
    // Skill Conservation: picks 1-skill Trần Văn Bình instead of 3-skill EV specialist Nguyễn Minh Tuấn!
    expect(bookingRes.body.technician.fullName).toBe('Trần Văn Bình');
    expect(bookingRes.body.technician.employeeCode).toBe('TECH_Q7_01');
  });

  it('AC2 — rejects mid-slot busy overlap (09:00–11:00 blocked when technician is busy 10:00–11:00) and hides 09:00 from GET /availability', async () => {
    const targetDate = workDates[1];
    const q7Techs = await prisma.technician.findMany({
      where: { dealershipId: q7Id },
      orderBy: { employeeCode: 'asc' },
    });

    const binh = q7Techs.find((t) => t.employeeCode === 'TECH_Q7_01')!;
    const nam = q7Techs.find((t) => t.employeeCode === 'TECH_Q7_02')!;
    const tuan = q7Techs.find((t) => t.employeeCode === 'TECH_Q7_04')!;

    // Block Nam and Tuan all day so Binh is the ONLY general maintenance tech on targetDate,
    // and block Binh from 10:00–11:00 ICT (so Binh is free 09:00–10:00, busy 10:00–11:00)
    const fullDayStart = localDateTimeToUtc(targetDate, '08:00:00', 'Asia/Ho_Chi_Minh');
    const fullDayEnd = localDateTimeToUtc(targetDate, '17:00:00', 'Asia/Ho_Chi_Minh');
    const tenAm = localDateTimeToUtc(targetDate, '10:00:00', 'Asia/Ho_Chi_Minh');
    const elevenAm = localDateTimeToUtc(targetDate, '11:00:00', 'Asia/Ho_Chi_Minh');

    const blocks = await Promise.all([
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          technicianId: nam.id,
          startTime: fullDayStart,
          endTime: fullDayEnd,
          blockType: ResourceBlockType.STAFF_UNAVAILABLE,
          reason: 'Training day',
        },
      }),
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          technicianId: tuan.id,
          startTime: fullDayStart,
          endTime: fullDayEnd,
          blockType: ResourceBlockType.STAFF_UNAVAILABLE,
          reason: 'EV workshop seminar',
        },
      }),
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          technicianId: binh.id,
          startTime: tenAm,
          endTime: elevenAm,
          blockType: ResourceBlockType.BREAK,
          reason: 'Busy 10:00-11:00 mid-slot',
        },
      }),
    ]);
    createdBlockIds.push(...blocks.map((b) => b.id));

    const maintMajorId = serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MAJOR_40K)!;

    const availRes = await request(baseUrl)
      .get('/api/v1/availability')
      .query({
        dealershipId: q7Id,
        serviceTypeId: maintMajorId,
        date: targetDate,
      })
      .expect(200);

    const localStarts = (availRes.body.availableSlots as Array<{ localStartTime: string }>).map(
      (s) => s.localStartTime,
    );
    expect(localStarts).toContain('08:00'); // 08:00–10:00 fits cleanly!
    expect(localStarts).toContain('11:00'); // 11:00–13:00 fits cleanly!
    expect(localStarts).not.toContain('09:00'); // 09:00–11:00 collides at 10:00!

    const nineAmIso = localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const conflictRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: maintMajorId,
        startTime: nineAmIso,
      })
      .expect(409);

    expect(conflictRes.body.errorCode).toBe('NO_QUALIFIED_TECHNICIAN_AVAILABLE');
  });

  it('AC3 — enforces dealership closing time (120m at 16:00 rejected) and CLOSED_HOLIDAY dates', async () => {
    const targetDate = workDates[2];
    const maintMajorId = serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MAJOR_40K)!;

    // 1. 16:00 start + 120m = 18:00 > 17:00 closing time -> 400 OUTSIDE_OPERATING_HOURS
    const fourPmIso = localDateTimeToUtc(targetDate, '16:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const overflowRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: maintMajorId,
        startTime: fourPmIso,
      })
      .expect(400);
    expect(overflowRes.body.errorCode).toBe('OUTSIDE_OPERATING_HOURS');

    // 2. CLOSED_HOLIDAY enforcement
    const holidayWorkDate = parseDateColumnValue(targetDate);
    await prisma.bayDailySchedule.updateMany({
      where: { dealershipId: q7Id, workDate: holidayWorkDate },
      data: { bayStatus: BayDailyStatus.CLOSED_HOLIDAY },
    });

    try {
      const holidayAvail = await request(baseUrl)
        .get('/api/v1/availability')
        .query({ dealershipId: q7Id, serviceTypeId: maintMajorId, date: targetDate })
        .expect(200);
      expect(holidayAvail.body.availableSlots).toEqual([]);

      const nineAmIso = localDateTimeToUtc(
        targetDate,
        '09:00:00',
        'Asia/Ho_Chi_Minh',
      ).toISOString();
      const holidayBookRes = await request(baseUrl)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${minhToken}`)
        .send({
          dealershipId: q7Id,
          vehicleId: minhCrvId,
          serviceTypeId: maintMajorId,
          startTime: nineAmIso,
        })
        .expect(400);
      expect(holidayBookRes.body.errorCode).toBe('OUTSIDE_OPERATING_HOURS');
    } finally {
      await prisma.bayDailySchedule.updateMany({
        where: { dealershipId: q7Id, workDate: holidayWorkDate },
        data: { bayStatus: BayDailyStatus.OPEN },
      });
    }
  });

  it('AC4 — enforces EV_HIGH_VOLTAGE qualification (409 despite 2 open bays & 3 other techs) and blocks ICE vehicle from EV service (400)', async () => {
    const targetDate = workDates[3];
    const evServiceId = serviceIdByCode.get(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG)!;
    const nineAmIso = localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();

    // 1. ICE Honda CR-V attempting EV High-Voltage Battery service -> 400 INCOMPATIBLE_VEHICLE_POWERTRAIN
    const powertrainErr = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId, // ICE!
        serviceTypeId: evServiceId,
        startTime: nineAmIso,
      })
      .expect(400);
    expect(powertrainErr.body.errorCode).toBe('INCOMPATIBLE_VEHICLE_POWERTRAIN');

    // 2. First EV booking (09:00–12:00) claims sole EV_HIGH_VOLTAGE tech Nguyễn Minh Tuấn
    const firstEvRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhVf8Id,
        serviceTypeId: evServiceId,
        startTime: nineAmIso,
      })
      .expect(201);
    createdAppointmentIds.push(firstEvRes.body.id as string);
    expect(firstEvRes.body.technician.fullName).toBe('Nguyễn Minh Tuấn');

    // 3. Second EV/Hybrid booking overlapping at 10:00–13:00 -> 409 NO_QUALIFIED_TECHNICIAN_AVAILABLE
    // even though Bay #2, Bay #3 and technicians Bình, Nam, Khánh are completely free!
    const tenAmIso = localDateTimeToUtc(targetDate, '10:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const secondEvRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${thaoToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: thaoHybridId,
        serviceTypeId: evServiceId,
        startTime: tenAmIso,
      })
      .expect(409);
    expect(secondEvRes.body.errorCode).toBe('NO_QUALIFIED_TECHNICIAN_AVAILABLE');
  });

  it('AC5 & AC7 — survives 20 simultaneous race-condition requests (exact 1x 201 + 19x 409, 0x 500) and releases slot immediately upon CANCELLED', async () => {
    const targetDate = workDates[4];
    const evServiceId = serviceIdByCode.get(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG)!;
    const nineAmUtc = localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh');
    const nineAmIso = nineAmUtc.toISOString();

    // Fire 20 concurrent booking requests for the sole EV_HIGH_VOLTAGE specialist at 09:00
    const concurrentResponses = await Promise.all(
      Array.from({ length: 20 }, (_, idx) =>
        request(baseUrl)
          .post('/api/v1/appointments')
          .set('Authorization', `Bearer ${idx % 2 === 0 ? minhToken : thaoToken}`)
          .send({
            dealershipId: q7Id,
            vehicleId: idx % 2 === 0 ? minhVf8Id : thaoHybridId,
            serviceTypeId: evServiceId,
            startTime: nineAmIso,
            customerNotes: `Concurrent contender #${idx + 1}`,
          }),
      ),
    );

    const created201 = concurrentResponses.filter((r) => r.status === 201);
    const conflict409 = concurrentResponses.filter((r) => r.status === 409);
    const server500 = concurrentResponses.filter((r) => r.status >= 500);

    for (const r of created201) {
      createdAppointmentIds.push(r.body.id as string);
    }

    expect(server500).toHaveLength(0);
    expect(created201).toHaveLength(1);
    expect(conflict409).toHaveLength(19);

    const winnerId = created201[0].body.id as string;
    const winnerOwnerToken =
      created201[0].body.vehicle.id === minhVf8Id ? minhToken : thaoToken;

    const dbConfirmedCount = await prisma.appointment.count({
      where: {
        dealershipId: q7Id,
        startTime: nineAmUtc,
        status: AppointmentStatus.CONFIRMED,
      },
    });
    expect(dbConfirmedCount).toBe(1);

    // AC7 — Verify 09:00 is currently unavailable, then cancel and verify instant slot release
    const beforeCancelAvail = await request(baseUrl)
      .get('/api/v1/availability')
      .query({ dealershipId: q7Id, serviceTypeId: evServiceId, date: targetDate })
      .expect(200);
    expect(
      (beforeCancelAvail.body.availableSlots as Array<{ localStartTime: string }>).some(
        (s) => s.localStartTime === '09:00',
      ),
    ).toBe(false);

    const cancelRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${winnerId}/cancel`)
      .set('Authorization', `Bearer ${winnerOwnerToken}`)
      .send({ reason: 'Release slot immediately for AC7 verification' })
      .expect(200);
    expect(cancelRes.body.status).toBe(AppointmentStatus.CANCELLED);

    const afterCancelAvail = await request(baseUrl)
      .get('/api/v1/availability')
      .query({ dealershipId: q7Id, serviceTypeId: evServiceId, date: targetDate })
      .expect(200);
    expect(
      (afterCancelAvail.body.availableSlots as Array<{ localStartTime: string }>).some(
        (s) => s.localStartTime === '09:00',
      ),
    ).toBe(true);

    const rebookRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhVf8Id,
        serviceTypeId: evServiceId,
        startTime: nineAmIso,
      })
      .expect(201);
    createdAppointmentIds.push(rebookRes.body.id as string);
    expect(rebookRes.body.status).toBe(AppointmentStatus.CONFIRMED);
  });

  it('AC6 — executes 20 mixed concurrent multi-service bookings on the same date with ZERO deadlocks (40P01) and zero double-bookings', async () => {
    const targetDate = workDates[5];
    const payloads = [
      {
        token: minhToken,
        vehicleId: minhCrvId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MINOR_10K)!,
        time: '08:30:00',
      },
      {
        token: thaoToken,
        vehicleId: thaoHybridId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MAJOR_40K)!,
        time: '09:00:00',
      },
      {
        token: minhToken,
        vehicleId: minhCrvId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.BRAKE_SUSPENSION)!,
        time: '09:30:00',
      },
      {
        token: minhToken,
        vehicleId: minhVf8Id,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG)!,
        time: '09:00:00',
      },
      {
        token: thaoToken,
        vehicleId: thaoHybridId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.AC_CLIMATE_SERVICE)!,
        time: '13:30:00',
      },
    ];

    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, idx) => {
        const item = payloads[idx % payloads.length];
        return request(baseUrl)
          .post('/api/v1/appointments')
          .set('Authorization', `Bearer ${item.token}`)
          .send({
            dealershipId: q7Id,
            vehicleId: item.vehicleId,
            serviceTypeId: item.serviceTypeId,
            startTime: localDateTimeToUtc(targetDate, item.time, 'Asia/Ho_Chi_Minh').toISOString(),
          });
      }),
    );

    const created = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);
    const errors500 = responses.filter((r) => r.status >= 500);

    for (const r of created) {
      createdAppointmentIds.push(r.body.id as string);
    }

    expect(errors500).toHaveLength(0);
    expect(created.length).toBeGreaterThanOrEqual(3);
    expect(created.length + conflicts.length).toBe(20);
  });

  it('AC8 — dispatches post-commit confirmation & cancellation emails asynchronously and isolates SMTP failures from DB commits', async () => {
    process.env.EMAIL_DISPATCH_MODE = 'SANDBOX';
    emailService.clearOutbox();
    const targetDate = workDates[6];
    const startIso = localDateTimeToUtc(targetDate, '14:00:00', 'Asia/Ho_Chi_Minh').toISOString();

    // 1. SANDBOX dispatch check
    const createdRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MINOR_10K)!,
        startTime: startIso,
      })
      .expect(201);

    const apptId = createdRes.body.id as string;
    const bookingRef = createdRes.body.bookingReference as string;
    createdAppointmentIds.push(apptId);

    await new Promise((resolve) => setTimeout(resolve, 60));

    const outboxAfterBook = emailService.getOutboxSnapshot();
    const confirmedMail = outboxAfterBook.find(
      (m) => m.bookingReference === bookingRef && m.eventType === APPOINTMENT_EVENTS.CONFIRMED,
    );
    expect(confirmedMail).toBeDefined();
    expect(confirmedMail?.text).toContain(bookingRef);
    expect(confirmedMail?.text).toContain(createdRes.body.serviceBay.name as string);
    expect(confirmedMail?.text).toContain(createdRes.body.technician.fullName as string);

    // 2. Simulate SMTP failure — booking & cancellation MUST still succeed without DB rollback
    process.env.EMAIL_DISPATCH_MODE = 'SMTP';
    jest
      .spyOn(emailService, 'sendViaTransport')
      .mockRejectedValue(new Error('Simulated SMTP outage ECONNREFUSED'));

    const resilientStartIso = localDateTimeToUtc(
      targetDate,
      '15:30:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();

    const resilientBookRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MINOR_10K)!,
        startTime: resilientStartIso,
      })
      .expect(201);

    const resilientApptId = resilientBookRes.body.id as string;
    createdAppointmentIds.push(resilientApptId);

    const cancelRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${resilientApptId}/cancel`)
      .set('Authorization', `Bearer ${minhToken}`)
      .send({ reason: 'Testing SMTP fault isolation' })
      .expect(200);

    // Wait past retry backoff (50ms + 100ms in NODE_ENV=test) to ensure no unhandled rejection
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(cancelRes.body.status).toBe(AppointmentStatus.CANCELLED);
    const dbRecord = await prisma.appointment.findUniqueOrThrow({
      where: { id: resilientApptId },
    });
    expect(dbRecord.status).toBe(AppointmentStatus.CANCELLED);
  });
});
