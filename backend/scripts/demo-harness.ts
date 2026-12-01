import * as assert from 'node:assert/strict';
import { NestFactory } from '@nestjs/core';
import { AppointmentStatus, PowertrainType, RosterAttendanceStatus } from '@prisma/client';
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

interface HttpResult<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}

async function apiCall<T = Record<string, unknown>>(
  baseUrl: string,
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<HttpResult<T>> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  const parsed = (text ? JSON.parse(text) : {}) as T;
  return { status: res.status, body: parsed, headers: res.headers };
}

async function runDemoHarness(): Promise<void> {
  process.env.CHAT_PROVIDER_MODE = 'MOCK';
  process.env.EMAIL_DISPATCH_MODE = 'SANDBOX';

  const app = await NestFactory.create(AppModule, { logger: false });
  configureNestApp(app);
  await app.listen(0);

  const address = app.getHttpServer().address();
  const port = typeof address === 'object' && address ? address.port : 3001;
  const baseUrl = `http://127.0.0.1:${port}`;
  const prisma = app.get(PrismaService);

  const createdApptIds: string[] = [];
  const modifiedRosterIds: string[] = [];
  let createdChatUserId: string | null = null;

  try {
    const [q7, holidays, serviceTypes] = await Promise.all([
      prisma.dealership.findUniqueOrThrow({ where: { code: DEALERSHIP_CODES.HCM_Q7 } }),
      prisma.dealershipHoliday.findMany(),
      prisma.serviceType.findMany(),
    ]);

    const serviceByCode = new Map(serviceTypes.map((s) => [s.code, s.id]));
    const holidayDates = new Set(holidays.map((h) => formatDateColumnValue(h.holidayDate)));
    const todayLocal = formatLocalDateInTimezone(new Date(), 'Asia/Ho_Chi_Minh');

    const workDates: string[] = [];
    for (let offset = 4; offset <= 29 && workDates.length < 4; offset += 1) {
      const candidate = addDaysToDateString(todayLocal, offset);
      if (getIsoWeekday(candidate) !== 7 && !holidayDates.has(candidate)) {
        workDates.push(candidate);
      }
    }

    const [minhLogin, thaoLogin, hungLogin] = await Promise.all([
      apiCall<{ accessToken: string; user: { id: string; vehicles: Array<{ id: string; powertrain: PowertrainType }> } }>(
        baseUrl,
        '/api/v1/auth/login',
        { method: 'POST', body: { email: DEMO_EMAILS.CUSTOMER_MINH, password: DEMO_DEFAULT_PASSWORD } },
      ),
      apiCall<{ accessToken: string; user: { vehicles: Array<{ id: string }> } }>(
        baseUrl,
        '/api/v1/auth/login',
        { method: 'POST', body: { email: DEMO_EMAILS.CUSTOMER_THAO, password: DEMO_DEFAULT_PASSWORD } },
      ),
      apiCall<{ accessToken: string }>(baseUrl, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: DEMO_EMAILS.MANAGER_HUNG, password: DEMO_DEFAULT_PASSWORD },
      }),
    ]);

    const minhToken = minhLogin.body.accessToken;
    const thaoToken = thaoLogin.body.accessToken;
    const hungToken = hungLogin.body.accessToken;
    createdChatUserId = minhLogin.body.user.id;

    const minhCrvId = minhLogin.body.user.vehicles.find((v) => v.powertrain === PowertrainType.ICE)!.id;
    const minhVf8Id = minhLogin.body.user.vehicles.find((v) => v.powertrain === PowertrainType.EV)!.id;
    const thaoHybridId = thaoLogin.body.user.vehicles[0].id;

    // -------------------------------------------------------------------------
    // SCENARIO 1: Happy Path & Skill Conservation (40k km, 120m)
    // -------------------------------------------------------------------------
    const s1StartIso = localDateTimeToUtc(workDates[0], '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const s1Res = await apiCall<{ id: string; bookingReference: string; technician: { fullName: string }; serviceBay: { bayCode: string } }>(
      baseUrl,
      '/api/v1/appointments',
      {
        method: 'POST',
        token: minhToken,
        body: {
          dealershipId: q7.id,
          vehicleId: minhCrvId,
          serviceTypeId: serviceByCode.get(SERVICE_TYPE_CODES.MAINT_MAJOR_40K)!,
          startTime: s1StartIso,
        },
      },
    );
    assert.equal(s1Res.status, 201);
    createdApptIds.push(s1Res.body.id);
    assert.equal(s1Res.body.technician.fullName, 'Trần Văn Bình');

    // -------------------------------------------------------------------------
    // SCENARIO 2: EV Specialist Sick Leave -> AWAITING_REASSIGNMENT & Skill Guard
    // -------------------------------------------------------------------------
    const s2Date = workDates[1];
    const s2StartIso = localDateTimeToUtc(s2Date, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const evBook = await apiCall<{ id: string; technician: { id: string; fullName: string } }>(
      baseUrl,
      '/api/v1/appointments',
      {
        method: 'POST',
        token: minhToken,
        body: {
          dealershipId: q7.id,
          vehicleId: minhVf8Id,
          serviceTypeId: serviceByCode.get(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG)!,
          startTime: s2StartIso,
        },
      },
    );
    assert.equal(evBook.status, 201);
    createdApptIds.push(evBook.body.id);
    assert.equal(evBook.body.technician.fullName, 'Nguyễn Minh Tuấn');

    const tuanRoster = await prisma.technicianDailyRoster.findUniqueOrThrow({
      where: {
        technicianId_workDate: {
          technicianId: evBook.body.technician.id,
          workDate: parseDateColumnValue(s2Date),
        },
      },
    });
    modifiedRosterIds.push(tuanRoster.id);

    const sickRes = await apiCall<{ impactedAppointments: Array<{ status: string }> }>(
      baseUrl,
      `/api/v1/operations/rosters/technicians/${tuanRoster.id}`,
      {
        method: 'PATCH',
        token: hungToken,
        body: { attendanceStatus: RosterAttendanceStatus.SICK_LEAVE, absenceReason: 'Demo sick leave' },
      },
    );
    assert.equal(sickRes.status, 200);
    assert.equal(sickRes.body.impactedAppointments[0].status, AppointmentStatus.AWAITING_REASSIGNMENT);

    const optsRes = await apiCall<{ eligibleTechnicians: unknown[] }>(
      baseUrl,
      `/api/v1/appointments/${evBook.body.id}/replacement-options`,
      { token: hungToken },
    );
    assert.equal(optsRes.status, 200);
    assert.equal(optsRes.body.eligibleTechnicians.length, 0);

    // -------------------------------------------------------------------------
    // SCENARIO 3: 20-Way Concurrency Race Condition (1x 201 Created + 19x 409 Conflict)
    // -------------------------------------------------------------------------
    const s3Date = workDates[2];
    const s3StartIso = localDateTimeToUtc(s3Date, '09:00:00', 'Asia/Ho_Chi_Minh').toISOString();
    const evServiceId = serviceByCode.get(SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG)!;

    const raceResults = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        apiCall<{ id?: string }>(baseUrl, '/api/v1/appointments', {
          method: 'POST',
          token: i % 2 === 0 ? minhToken : thaoToken,
          body: {
            dealershipId: q7.id,
            vehicleId: i % 2 === 0 ? minhVf8Id : thaoHybridId,
            serviceTypeId: evServiceId,
            startTime: s3StartIso,
          },
        }),
      ),
    );
    const raceWins = raceResults.filter((r) => r.status === 201);
    const raceConflicts = raceResults.filter((r) => r.status === 409);
    for (const win of raceWins) {
      if (win.body.id) createdApptIds.push(win.body.id);
    }
    assert.equal(raceWins.length, 1);
    assert.equal(raceConflicts.length, 19);

    // -------------------------------------------------------------------------
    // SCENARIO 4: AI Chat Two-Turn Confirmation Gate + Out-of-Scope Bodywork SG-08
    // -------------------------------------------------------------------------
    const s4Date = workDates[3];
    const turn1 = await apiCall<{ sessionId: string; citations: string[] }>(
      baseUrl,
      '/api/v1/chat/messages',
      {
        method: 'POST',
        token: minhToken,
        body: {
          vehicleId: minhCrvId,
          message: `Xe CR-V của anh chạy 4 vạn km rồi, ngày ${s4Date} Quận 7 lúc 09:00 còn chỗ không?`,
        },
      },
    );
    assert.equal(turn1.status, 200);
    assert.ok(turn1.body.citations.includes('SG-02'));

    const turn2 = await apiCall<{ confirmedAppointment: { id: string; bookingReference: string } | null }>(
      baseUrl,
      '/api/v1/chat/messages',
      {
        method: 'POST',
        token: minhToken,
        body: { sessionId: turn1.body.sessionId, message: 'OK chốt giúp anh lúc 09:00 nhé' },
      },
    );
    assert.equal(turn2.status, 200);
    assert.ok(turn2.body.confirmedAppointment !== null);
    createdApptIds.push(turn2.body.confirmedAppointment.id);

    const outOfScope = await apiCall<{ citations: string[]; confirmedAppointment: unknown }>(
      baseUrl,
      '/api/v1/chat/messages',
      {
        method: 'POST',
        token: minhToken,
        body: { sessionId: turn1.body.sessionId, message: 'Xe anh móp cửa muốn đặt lịch đồng sơn' },
      },
    );
    assert.equal(outOfScope.status, 200);
    assert.deepEqual(outOfScope.body.citations, ['SG-08']);
    assert.equal(outOfScope.body.confirmedAppointment, null);

    const metricsRes = await apiCall(baseUrl, '/api/v1/metrics');
    assert.equal(metricsRes.status, 200);

    process.stdout.write(
      JSON.stringify(
        {
          event: 'demo_harness_passed',
          scenario1_skillConservation: {
            bookingReference: s1Res.body.bookingReference,
            assignedBay: s1Res.body.serviceBay.bayCode,
            assignedTech: s1Res.body.technician.fullName,
          },
          scenario2_evSickLeave: {
            downgradedStatus: sickRes.body.impactedAppointments[0].status,
            eligibleEvReplacements: optsRes.body.eligibleTechnicians.length,
          },
          scenario3_20WayConcurrency: {
            created201: raceWins.length,
            conflict409: raceConflicts.length,
          },
          scenario4_aiChatAndOutOfScope: {
            aiBookedReference: turn2.body.confirmedAppointment.bookingReference,
            bodyworkCitations: outOfScope.body.citations,
          },
          metricsSnapshot: metricsRes.body,
        },
        null,
        2,
      ) + '\n',
    );
  } finally {
    if (createdApptIds.length > 0) {
      await prisma.appointment.deleteMany({ where: { id: { in: createdApptIds } } });
    }
    if (modifiedRosterIds.length > 0) {
      await prisma.technicianDailyRoster.updateMany({
        where: { id: { in: modifiedRosterIds } },
        data: { attendanceStatus: RosterAttendanceStatus.SCHEDULED, absenceReason: null },
      });
    }
    if (createdChatUserId) {
      await prisma.chatSession.deleteMany({ where: { userId: createdChatUserId } });
    }
    await app.close();
  }
}

void runDemoHarness().catch((err: unknown) => {
  process.stderr.write(`Demo harness failed: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
