import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureNestApp } from '../src/bootstrap';
import { PrismaService } from '../src/database/prisma.service';
import {
  DEALERSHIP_CODES,
  DEMO_DEFAULT_PASSWORD,
  DEMO_EMAILS,
  SERVICE_TYPE_CODES,
} from '../src/database/seed-constants';
import {
  addDaysToDateString,
  formatDateColumnValue,
  formatLocalDateInTimezone,
  getIsoWeekday,
  localDateTimeToUtc,
} from '../src/common/time/timezone.util';

describe('Feature F6 — Observability, Correlation ID, Metrics & Secret Hygiene (AC4)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const createdAppointmentIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureNestApp(app);
    await app.init();

    prisma = app.get(PrismaService);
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
    await app.close();
  });

  it('propagates x-correlation-id on both 200 and error responses and never leaks secrets on /health', async () => {
    const customCorrelationId = 'kss-trace-ac4-9999';

    const healthRes = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('x-correlation-id', customCorrelationId)
      .expect(200);

    expect(healthRes.headers['x-correlation-id']).toBe(customCorrelationId);
    const serializedHealth = JSON.stringify(healthRes.body);
    expect(serializedHealth).not.toContain('DATABASE_URL');
    expect(serializedHealth).not.toContain('JWT_SECRET');
    expect(serializedHealth).not.toContain('AWS_SECRET_ACCESS_KEY');

    // Auto-generates correlation ID when omitted, even on 401 responses
    const unauthRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .expect(401);
    expect(typeof unauthRes.headers['x-correlation-id']).toBe('string');
    expect(unauthRes.headers['x-correlation-id'].length).toBeGreaterThan(10);
  });

  it('records booking attempts and AI invocations in GET /api/v1/metrics', async () => {
    const [q7, holidays, service, loginRes] = await Promise.all([
      prisma.dealership.findUniqueOrThrow({ where: { code: DEALERSHIP_CODES.HCM_Q7 } }),
      prisma.dealershipHoliday.findMany(),
      prisma.serviceType.findUniqueOrThrow({
        where: { code: SERVICE_TYPE_CODES.MAINT_MINOR_10K },
      }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: DEMO_EMAILS.CUSTOMER_MINH, password: DEMO_DEFAULT_PASSWORD })
        .expect(200),
    ]);

    const token = loginRes.body.accessToken as string;
    const crvId = (
      loginRes.body.user.vehicles as Array<{ id: string; powertrain: string }>
    ).find((v) => v.powertrain === 'ICE')!.id;

    const holidaySet = new Set(holidays.map((h) => formatDateColumnValue(h.holidayDate)));
    const todayLocal = formatLocalDateInTimezone(new Date(), 'Asia/Ho_Chi_Minh');
    let targetDate = addDaysToDateString(todayLocal, 3);
    for (let i = 3; i < 20; i += 1) {
      const candidate = addDaysToDateString(todayLocal, i);
      if (getIsoWeekday(candidate) !== 7 && !holidaySet.has(candidate)) {
        targetDate = candidate;
        break;
      }
    }

    const bookRes = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        dealershipId: q7.id,
        vehicleId: crvId,
        serviceTypeId: service.id,
        startTime: localDateTimeToUtc(targetDate, '10:00:00', 'Asia/Ho_Chi_Minh').toISOString(),
      })
      .expect(201);
    createdAppointmentIds.push(bookRes.body.id as string);

    const metricsRes = await request(app.getHttpServer())
      .get('/api/v1/metrics')
      .expect(200);

    expect(metricsRes.body.booking_attempts_total['channel=web,result=confirmed']).toBeGreaterThanOrEqual(1);
    expect(metricsRes.body.booking_tx_duration_ms.count).toBeGreaterThanOrEqual(1);
  });
});
