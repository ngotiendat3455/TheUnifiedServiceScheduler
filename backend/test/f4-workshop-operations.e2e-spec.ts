import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AppointmentStatus,
  PowertrainType,
  ResourceBlockType,
  RosterAttendanceStatus,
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

describe('Feature F4 — Workshop Operations, Intraday Block Time, Manual Reassign & Rolling Scheduler (AC1–AC7)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;

  let q7Id: string;
  let minhToken: string;
  let thaoToken: string;
  let advisorLanToken: string;
  let managerHungToken: string;

  let minhCrvId: string;
  let minhVf8Id: string;
  let thaoHybridId: string;
  let serviceIdByCode: Map<string, string>;
  let q7Bays: Array<{ id: string; bayCode: string; name: string }>;
  let q7TechByCode: Map<string, { id: string; employeeCode: string; fullName: string }>;
  let workDates: string[];

  const createdAppointmentIds: string[] = [];
  const createdBlockIds: string[] = [];
  const modifiedRosterIds: string[] = [];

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

    const [q7, holidays, serviceTypes, minhLogin, thaoLogin, lanLogin, hungLogin] =
      await Promise.all([
        prisma.dealership.findUniqueOrThrow({
          where: { code: DEALERSHIP_CODES.HCM_Q7 },
          include: {
            serviceBays: { orderBy: { bayCode: 'asc' } },
            technicians: { orderBy: { employeeCode: 'asc' } },
          },
        }),
        prisma.dealershipHoliday.findMany(),
        prisma.serviceType.findMany(),
        request(baseUrl)
          .post('/api/v1/auth/login')
          .send({ email: DEMO_EMAILS.CUSTOMER_MINH, password: DEMO_DEFAULT_PASSWORD }),
        request(baseUrl)
          .post('/api/v1/auth/login')
          .send({ email: DEMO_EMAILS.CUSTOMER_THAO, password: DEMO_DEFAULT_PASSWORD }),
        request(baseUrl)
          .post('/api/v1/auth/login')
          .send({ email: DEMO_EMAILS.ADVISOR_LAN, password: DEMO_DEFAULT_PASSWORD }),
        request(baseUrl)
          .post('/api/v1/auth/login')
          .send({ email: DEMO_EMAILS.MANAGER_HUNG, password: DEMO_DEFAULT_PASSWORD }),
      ]);

    q7Id = q7.id;
    q7Bays = q7.serviceBays.map((b) => ({ id: b.id, bayCode: b.bayCode, name: b.name }));
    q7TechByCode = new Map(
      q7.technicians.map((t) => [
        t.employeeCode,
        { id: t.id, employeeCode: t.employeeCode, fullName: t.fullName },
      ]),
    );

    minhToken = minhLogin.body.accessToken as string;
    thaoToken = thaoLogin.body.accessToken as string;
    advisorLanToken = lanLogin.body.accessToken as string;
    managerHungToken = hungLogin.body.accessToken as string;

    const minhVehicles = minhLogin.body.user.vehicles as Array<{
      id: string;
      powertrain: PowertrainType;
    }>;
    minhCrvId = minhVehicles.find((v) => v.powertrain === PowertrainType.ICE)!.id;
    minhVf8Id = minhVehicles.find((v) => v.powertrain === PowertrainType.EV)!.id;
    thaoHybridId = (thaoLogin.body.user.vehicles as Array<{ id: string }>)[0].id;

    serviceIdByCode = new Map(serviceTypes.map((st) => [st.code, st.id]));

    const holidaySet = new Set(holidays.map((h) => formatDateColumnValue(h.holidayDate)));
    const todayLocal = formatLocalDateInTimezone(new Date(), 'Asia/Ho_Chi_Minh');

    workDates = [];
    for (let offset = 3; offset <= 29 && workDates.length < 8; offset += 1) {
      const candidate = addDaysToDateString(todayLocal, offset);
      if (getIsoWeekday(candidate) !== 7 && !holidaySet.has(candidate)) {
        workDates.push(candidate);
      }
    }
  });

  afterEach(async () => {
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
    if (modifiedRosterIds.length > 0) {
      await prisma.technicianDailyRoster.updateMany({
        where: { id: { in: [...modifiedRosterIds] } },
        data: {
          attendanceStatus: RosterAttendanceStatus.SCHEDULED,
          absenceReason: null,
        },
      });
      modifiedRosterIds.length = 0;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('AC1 — blocks only the exact intraday window [13:00, 14:30) on Bay #1 while keeping morning and late-afternoon open', async () => {
    const targetDate = workDates[0];
    const bay1 = q7Bays[0];
    const bay2 = q7Bays[1];
    const bay3 = q7Bays[2];

    const fullDayStart = localDateTimeToUtc(targetDate, '08:00:00', 'Asia/Ho_Chi_Minh');
    const fullDayEnd = localDateTimeToUtc(targetDate, '17:00:00', 'Asia/Ho_Chi_Minh');

    // Isolate Bay #1 by blocking Bay #2 and Bay #3 all day
    const bgBlocks = await Promise.all([
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          serviceBayId: bay2.id,
          startTime: fullDayStart,
          endTime: fullDayEnd,
          blockType: ResourceBlockType.MAINTENANCE,
          reason: 'Isolate Bay #1 for AC1',
        },
      }),
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          serviceBayId: bay3.id,
          startTime: fullDayStart,
          endTime: fullDayEnd,
          blockType: ResourceBlockType.MAINTENANCE,
          reason: 'Isolate Bay #1 for AC1',
        },
      }),
    ]);
    createdBlockIds.push(...bgBlocks.map((b) => b.id));

    // Advisor Lan creates intraday Block Time on Bay #1: 13:00–14:30 ICT
    const blockStartIso = localDateTimeToUtc(
      targetDate,
      '13:00:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();
    const blockEndIso = localDateTimeToUtc(
      targetDate,
      '14:30:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();

    const createBlockRes = await request(baseUrl)
      .post('/api/v1/operations/resource-blocks')
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .send({
        serviceBayId: bay1.id,
        startTime: blockStartIso,
        endTime: blockEndIso,
        blockType: ResourceBlockType.MAINTENANCE,
        reason: 'Bảo trì van thủy lực cầu nâng #1',
      })
      .expect(201);

    const bay1BlockId = createBlockRes.body.resourceBlock.id as string;
    createdBlockIds.push(bay1BlockId);

    const minorServiceId = serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MINOR_10K)!; // 60m

    // Check availability on targetDate
    const availRes = await request(baseUrl)
      .get('/api/v1/availability')
      .query({ dealershipId: q7Id, serviceTypeId: minorServiceId, date: targetDate })
      .expect(200);

    const slotTimes = (availRes.body.availableSlots as Array<{ localStartTime: string }>).map(
      (s) => s.localStartTime,
    );
    expect(slotTimes).toContain('09:00');
    expect(slotTimes).toContain('12:00'); // 12:00–13:00 fits right before 13:00 block!
    expect(slotTimes).not.toContain('12:30'); // 12:30–13:30 overlaps 13:00
    expect(slotTimes).not.toContain('13:00');
    expect(slotTimes).not.toContain('13:30');
    expect(slotTimes).not.toContain('14:00'); // 14:00–15:00 overlaps 14:30
    expect(slotTimes).toContain('14:30'); // 14:30–15:30 fits right after 14:30 block!
    expect(slotTimes).toContain('15:00');

    // Morning 09:00–10:00 and Afternoon 15:00–16:00 book cleanly on Bay #1
    const morningBook = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: minorServiceId,
        startTime: localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString(),
      })
      .expect(201);
    createdAppointmentIds.push(morningBook.body.id as string);
    expect(morningBook.body.serviceBay.id).toBe(bay1.id);

    const afternoonBook = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${thaoToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: thaoHybridId,
        serviceTypeId: minorServiceId,
        startTime: localDateTimeToUtc(targetDate, '15:00:00', 'Asia/Ho_Chi_Minh').toISOString(),
      })
      .expect(201);
    createdAppointmentIds.push(afternoonBook.body.id as string);
    expect(afternoonBook.body.serviceBay.id).toBe(bay1.id);

    // Booking inside blocked 13:30–14:30 fails with 409 NO_SERVICE_BAY_AVAILABLE
    const blockedAttempt = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: minorServiceId,
        startTime: localDateTimeToUtc(targetDate, '13:30:00', 'Asia/Ho_Chi_Minh').toISOString(),
      })
      .expect(409);
    expect(blockedAttempt.body.errorCode).toBe('NO_SERVICE_BAY_AVAILABLE');

    // Removing the block reopens 13:30 immediately
    await request(baseUrl)
      .delete(`/api/v1/operations/resource-blocks/${bay1BlockId}`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .expect(200);

    const reopenedAvail = await request(baseUrl)
      .get('/api/v1/availability')
      .query({ dealershipId: q7Id, serviceTypeId: minorServiceId, date: targetDate })
      .expect(200);
    expect(
      (reopenedAvail.body.availableSlots as Array<{ localStartTime: string }>).some(
        (s) => s.localStartTime === '13:30',
      ),
    ).toBe(true);
  });

  it('AC2 & AC3 — downgrades booking to AWAITING_REASSIGNMENT on SICK_LEAVE while holding Bay #1, then manually reassigns qualified tech back to CONFIRMED', async () => {
    const targetDate = workDates[1];
    const brakeServiceId = serviceIdByCode.get(SERVICE_TYPE_CODES.BRAKE_SUSPENSION)!; // 90m, BRAKE_CHASSIS
    const nineAmIso = localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();

    // 1. Book BRAKE_SUSPENSION (09:00–10:30): Skill Conservation picks 2-skill Phạm Quốc Khánh + Bay #1
    const bookRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: brakeServiceId,
        startTime: nineAmIso,
      })
      .expect(201);

    const apptId = bookRes.body.id as string;
    createdAppointmentIds.push(apptId);
    expect(bookRes.body.technician.fullName).toBe('Phạm Quốc Khánh');
    expect(bookRes.body.serviceBay.bayCode).toBe('BAY_01');

    // 2. Manager marks Khánh's roster on targetDate as SICK_LEAVE
    const khanh = q7TechByCode.get('TECH_Q7_03')!;
    const khanhRoster = await prisma.technicianDailyRoster.findUniqueOrThrow({
      where: {
        technicianId_workDate: {
          technicianId: khanh.id,
          workDate: parseDateColumnValue(targetDate),
        },
      },
    });
    modifiedRosterIds.push(khanhRoster.id);

    const sickRes = await request(baseUrl)
      .patch(`/api/v1/operations/rosters/technicians/${khanhRoster.id}`)
      .set('Authorization', `Bearer ${managerHungToken}`)
      .send({
        attendanceStatus: RosterAttendanceStatus.SICK_LEAVE,
        absenceReason: 'Sốt xuất huyết xin nghỉ ốm',
      })
      .expect(200);

    expect(sickRes.body.impactedAppointments).toHaveLength(1);
    expect(sickRes.body.impactedAppointments[0].id).toBe(apptId);
    expect(sickRes.body.impactedAppointments[0].status).toBe(
      AppointmentStatus.AWAITING_REASSIGNMENT,
    );
    expect(sickRes.body.impactedAppointments[0].reassignmentReason).toBe('TECHNICIAN_SICK_LEAVE');

    // 3. Verify Partial Resource Hold on Bay #1:
    // Block Bay #2 and Bay #3 from 09:00–10:30 -> new customer trying to book 09:00 MUST get 409 NO_SERVICE_BAY_AVAILABLE
    // because Bay #1 is STILL locked by the AWAITING_REASSIGNMENT booking!
    const windowStart = localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh');
    const windowEnd = localDateTimeToUtc(targetDate, '10:30:00', 'Asia/Ho_Chi_Minh');
    const tempBlocks = await Promise.all([
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          serviceBayId: q7Bays[1].id,
          startTime: windowStart,
          endTime: windowEnd,
          blockType: ResourceBlockType.MAINTENANCE,
          reason: 'Test Bay #1 hold',
        },
      }),
      prisma.resourceBlock.create({
        data: {
          dealershipId: q7Id,
          serviceBayId: q7Bays[2].id,
          startTime: windowStart,
          endTime: windowEnd,
          blockType: ResourceBlockType.MAINTENANCE,
          reason: 'Test Bay #1 hold',
        },
      }),
    ]);
    createdBlockIds.push(...tempBlocks.map((b) => b.id));

    const stealAttempt = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${thaoToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: thaoHybridId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MINOR_10K)!,
        startTime: nineAmIso,
      })
      .expect(409);
    expect(stealAttempt.body.errorCode).toBe('NO_SERVICE_BAY_AVAILABLE');

    // 4. AC3 — Fetch replacement options: Lê Hoàng Nam (TECH_Q7_02, has BRAKE_CHASSIS) is eligible
    const optionsRes = await request(baseUrl)
      .get(`/api/v1/appointments/${apptId}/replacement-options`)
      .set('Authorization', `Bearer ${managerHungToken}`)
      .expect(200);

    expect(optionsRes.body.currentBayStillValid).toBe(true);
    expect(optionsRes.body.currentTechnicianStillValid).toBe(false);
    expect(optionsRes.body.eligibleTechnicians).toHaveLength(1);
    expect(optionsRes.body.eligibleTechnicians[0].fullName).toBe('Lê Hoàng Nam');

    // 5. Manager manually reassigns Lê Hoàng Nam -> status returns to CONFIRMED
    const nam = q7TechByCode.get('TECH_Q7_02')!;
    const reassignRes = await request(baseUrl)
      .post(`/api/v1/appointments/${apptId}/reassign`)
      .set('Authorization', `Bearer ${managerHungToken}`)
      .send({ technicianId: nam.id })
      .expect(200);

    expect(reassignRes.body.status).toBe(AppointmentStatus.CONFIRMED);
    expect(reassignRes.body.technician.id).toBe(nam.id);
    expect(reassignRes.body.reassignmentReason).toBeNull();
  });

  it('AC4 & AC5 — blocks unqualified reassignment (400 SKILL_MISMATCH) & IN_PROGRESS check-in when sole EV tech is sick, then resolves via Reschedule or Cancel', async () => {
    const sickDate = workDates[2];
    const recoveryDate = workDates[3];
    const evServiceId = serviceIdByCode.get(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG)!;
    const nineAmSickDateIso = localDateTimeToUtc(
      sickDate,
      '09:00:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();

    // 1. Book EV_HV_BATTERY_DIAG on sickDate -> assigned to sole EV tech Nguyễn Minh Tuấn
    const evBookRes = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhVf8Id,
        serviceTypeId: evServiceId,
        startTime: nineAmSickDateIso,
      })
      .expect(201);

    const evApptId = evBookRes.body.id as string;
    createdAppointmentIds.push(evApptId);
    expect(evBookRes.body.technician.fullName).toBe('Nguyễn Minh Tuấn');

    // 2. Sole EV specialist Nguyễn Minh Tuấn takes SICK_LEAVE on sickDate
    const tuan = q7TechByCode.get('TECH_Q7_04')!;
    const tuanRoster = await prisma.technicianDailyRoster.findUniqueOrThrow({
      where: {
        technicianId_workDate: {
          technicianId: tuan.id,
          workDate: parseDateColumnValue(sickDate),
        },
      },
    });
    modifiedRosterIds.push(tuanRoster.id);

    await request(baseUrl)
      .patch(`/api/v1/operations/rosters/technicians/${tuanRoster.id}`)
      .set('Authorization', `Bearer ${managerHungToken}`)
      .send({ attendanceStatus: RosterAttendanceStatus.SICK_LEAVE })
      .expect(200);

    // 3. AC4 — replacement-options returns 0 eligible technicians
    const evOptions = await request(baseUrl)
      .get(`/api/v1/appointments/${evApptId}/replacement-options`)
      .set('Authorization', `Bearer ${managerHungToken}`)
      .expect(200);
    expect(evOptions.body.eligibleTechnicians).toEqual([]);

    // Attempting to force-assign general mechanic Trần Văn Bình -> 400 SKILL_MISMATCH
    const binh = q7TechByCode.get('TECH_Q7_01')!;
    const mismatchRes = await request(baseUrl)
      .post(`/api/v1/appointments/${evApptId}/reassign`)
      .set('Authorization', `Bearer ${managerHungToken}`)
      .send({ technicianId: binh.id })
      .expect(400);
    expect(mismatchRes.body.errorCode).toBe('SKILL_MISMATCH');

    // Attempting to transition AWAITING_REASSIGNMENT -> IN_PROGRESS -> 400 APPOINTMENT_AWAITING_REASSIGNMENT
    const prematureStartRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${evApptId}/status`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .send({ status: AppointmentStatus.IN_PROGRESS })
      .expect(400);
    expect(prematureStartRes.body.errorCode).toBe('APPOINTMENT_AWAITING_REASSIGNMENT');

    const stillAwaiting = await prisma.appointment.findUniqueOrThrow({ where: { id: evApptId } });
    expect(stillAwaiting.status).toBe(AppointmentStatus.AWAITING_REASSIGNMENT);

    // 4. AC5 (Path A: Reschedule to recoveryDate when Tuấn is back on duty -> CONFIRMED!)
    const nineAmRecoveryIso = localDateTimeToUtc(
      recoveryDate,
      '09:00:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();

    const reschedRes = await request(baseUrl)
      .post(`/api/v1/appointments/${evApptId}/reschedule`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .send({ newStartTime: nineAmRecoveryIso })
      .expect(200);

    expect(reschedRes.body.status).toBe(AppointmentStatus.CONFIRMED);
    expect(reschedRes.body.reassignmentReason).toBeNull();
    expect(reschedRes.body.technician.id).toBe(tuan.id);
    expect(reschedRes.body.startTime).toBe(nineAmRecoveryIso);

    // 5. AC5 (Path B: Cancel an AWAITING_REASSIGNMENT booking releases held Bay immediately)
    const blockTriggerRes = await request(baseUrl)
      .post('/api/v1/operations/resource-blocks')
      .set('Authorization', `Bearer ${managerHungToken}`)
      .send({
        technicianId: tuan.id,
        startTime: nineAmRecoveryIso,
        endTime: localDateTimeToUtc(recoveryDate, '11:00:00', 'Asia/Ho_Chi_Minh').toISOString(),
        blockType: ResourceBlockType.STAFF_UNAVAILABLE,
        reason: 'Emergency offsite manufacturer call',
      })
      .expect(201);
    createdBlockIds.push(blockTriggerRes.body.resourceBlock.id as string);
    expect(blockTriggerRes.body.impactedAppointments[0].status).toBe(
      AppointmentStatus.AWAITING_REASSIGNMENT,
    );

    const cancelAwaitingRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${evApptId}/cancel`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .send({ reason: 'Customer opted to cancel and rebook next week' })
      .expect(200);
    expect(cancelAwaitingRes.body.status).toBe(AppointmentStatus.CANCELLED);
  });

  it('AC6 — verifies 1-hour pre-arrival confirmation, removes item from preArrivalQueue, transitions IN_PROGRESS -> COMPLETED, and guards holidays', async () => {
    const targetDate = workDates[4];
    const nineAmIso = localDateTimeToUtc(targetDate, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const eightAmRefIso = localDateTimeToUtc(
      targetDate,
      '08:00:00',
      'Asia/Ho_Chi_Minh',
    ).toISOString();

    const created = await request(baseUrl)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${minhToken}`)
      .send({
        dealershipId: q7Id,
        vehicleId: minhCrvId,
        serviceTypeId: serviceIdByCode.get(SERVICE_TYPE_CODES.MAINT_MINOR_10K)!,
        startTime: nineAmIso,
      })
      .expect(201);
    const apptId = created.body.id as string;
    createdAppointmentIds.push(apptId);

    // 1. Holiday guard: cannot mark targetDate as holiday while active appointment exists -> 409 HAS_ACTIVE_APPOINTMENTS
    const holidayConflict = await request(baseUrl)
      .post('/api/v1/operations/holidays')
      .set('Authorization', `Bearer ${managerHungToken}`)
      .send({ holidayDate: targetDate, name: 'Test Holiday Conflict' })
      .expect(409);
    expect(holidayConflict.body.errorCode).toBe('HAS_ACTIVE_APPOINTMENTS');

    // 2. Dashboard at 08:00 ICT (60m before 09:00 appointment) lists appointment in preArrivalQueue
    const dashBefore = await request(baseUrl)
      .get('/api/v1/operations/dashboard/daily')
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .query({ date: targetDate, referenceTime: eightAmRefIso })
      .expect(200);

    expect(dashBefore.body.bayRows).toHaveLength(3);
    expect(dashBefore.body.technicianRows).toHaveLength(4);
    expect(
      (dashBefore.body.preArrivalQueue as Array<{ appointmentId: string }>).some(
        (item) => item.appointmentId === apptId,
      ),
    ).toBe(true);

    // 3. Advisor Lan verifies customer arrival -> VERIFIED & removed from preArrivalQueue
    const verifyRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${apptId}/verify-arrival`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .expect(200);
    expect(verifyRes.body.arrivalConfirmationStatus).toBe('VERIFIED');
    expect(verifyRes.body.verifiedAt).not.toBeNull();

    const dashAfter = await request(baseUrl)
      .get('/api/v1/operations/dashboard/daily')
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .query({ date: targetDate, referenceTime: eightAmRefIso })
      .expect(200);
    expect(
      (dashAfter.body.preArrivalQueue as Array<{ appointmentId: string }>).some(
        (item) => item.appointmentId === apptId,
      ),
    ).toBe(false);

    // 4. Workshop progression: CONFIRMED -> IN_PROGRESS -> COMPLETED
    const inProgressRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .send({ status: AppointmentStatus.IN_PROGRESS })
      .expect(200);
    expect(inProgressRes.body.status).toBe(AppointmentStatus.IN_PROGRESS);

    const completedRes = await request(baseUrl)
      .patch(`/api/v1/appointments/${apptId}/status`)
      .set('Authorization', `Bearer ${advisorLanToken}`)
      .send({ status: AppointmentStatus.COMPLETED })
      .expect(200);
    expect(completedRes.body.status).toBe(AppointmentStatus.COMPLETED);
  });

  it('AC7 — executes POST /operations/rosters/sync non-destructively (backfilling missing days without overwriting SICK_LEAVE or resource_blocks)', async () => {
    const targetDate = workDates[5];
    const khanh = q7TechByCode.get('TECH_Q7_03')!;

    const khanhRoster = await prisma.technicianDailyRoster.findUniqueOrThrow({
      where: {
        technicianId_workDate: {
          technicianId: khanh.id,
          workDate: parseDateColumnValue(targetDate),
        },
      },
    });
    modifiedRosterIds.push(khanhRoster.id);

    await prisma.technicianDailyRoster.update({
      where: { id: khanhRoster.id },
      data: {
        attendanceStatus: RosterAttendanceStatus.SICK_LEAVE,
        absenceReason: 'Preserve across sync',
      },
    });

    const block = await prisma.resourceBlock.create({
      data: {
        dealershipId: q7Id,
        serviceBayId: q7Bays[0].id,
        startTime: localDateTimeToUtc(targetDate, '13:00:00', 'Asia/Ho_Chi_Minh'),
        endTime: localDateTimeToUtc(targetDate, '14:00:00', 'Asia/Ho_Chi_Minh'),
        blockType: ResourceBlockType.MAINTENANCE,
        reason: 'Preserve block across sync',
      },
    });
    createdBlockIds.push(block.id);

    // Delete 1 future bay schedule row so sync has missing horizon data to backfill
    const latestBaySchedule = await prisma.bayDailySchedule.findFirstOrThrow({
      where: { dealershipId: q7Id },
      orderBy: { workDate: 'desc' },
    });
    await prisma.bayDailySchedule.delete({ where: { id: latestBaySchedule.id } });

    const syncRes = await request(baseUrl)
      .post('/api/v1/operations/rosters/sync')
      .set('Authorization', `Bearer ${managerHungToken}`)
      .expect(200);

    expect(syncRes.body.baySchedulesInserted).toBeGreaterThanOrEqual(1);

    const [reloadedRoster, reloadedBlock] = await Promise.all([
      prisma.technicianDailyRoster.findUniqueOrThrow({ where: { id: khanhRoster.id } }),
      prisma.resourceBlock.findUniqueOrThrow({ where: { id: block.id } }),
    ]);

    expect(reloadedRoster.attendanceStatus).toBe(RosterAttendanceStatus.SICK_LEAVE);
    expect(reloadedRoster.absenceReason).toBe('Preserve across sync');
    expect(reloadedBlock.isActive).toBe(true);
  });
});
