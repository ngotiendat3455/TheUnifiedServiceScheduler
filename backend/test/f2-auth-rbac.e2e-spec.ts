import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PowertrainType, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureNestApp } from '../src/bootstrap';
import { PrismaService } from '../src/database/prisma.service';
import {
  DEALERSHIP_CODES,
  DEMO_DEFAULT_PASSWORD,
  DEMO_EMAILS,
} from '../src/database/seed-constants';

describe('Feature F2 — Auth, Dual-Token Cookie/Bearer & Persona RBAC (AC1–AC7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const createdUserEmails: string[] = [];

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
    process.env.ENABLE_DEMO_PERSONA_SWITCH = 'true';
    if (createdUserEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: [...createdUserEmails] } },
      });
      createdUserEmails.length = 0;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('AC1 — registers customer with bcrypt hash, strips privilege-escalation fields, sets HttpOnly cookie, and hides password_hash', async () => {
    const testEmail = `f2.ac1.${Date.now()}@example.com`;
    createdUserEmails.push(testEmail);

    const q7 = await prisma.dealership.findUniqueOrThrow({
      where: { code: DEALERSHIP_CODES.HCM_Q7 },
    });

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `  ${testEmail.toUpperCase()}  `,
        password: 'SecurePassword@2026',
        fullName: 'Phạm Hoàng Quân',
        phone: '0905111222',
        // Attacker attempts privilege escalation + dealership injection:
        role: UserRole.WORKSHOP_MANAGER,
        dealershipId: q7.id,
        initialVehicle: {
          vin: '1hgcm82633a777888',
          licensePlate: '51k-777.88',
          make: 'Honda',
          model: 'Civic e:HEV',
          year: 2025,
          powertrain: PowertrainType.HYBRID,
          currentMileageKm: 5200,
        },
      })
      .expect(201);

    expect(response.body.user.email).toBe(testEmail);
    expect(response.body.user.role).toBe(UserRole.CUSTOMER);
    expect(response.body.user.dealershipId).toBeNull();
    expect(response.body.user.vehicles).toHaveLength(1);
    expect(response.body.user.vehicles[0].vin).toBe('1HGCM82633A777888');
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(response.body.user.password_hash).toBeUndefined();
    expect(typeof response.body.accessToken).toBe('string');

    const setCookieHeader = response.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookieHeader).toBeDefined();
    const authCookie = setCookieHeader?.find((c) => c.startsWith('kss_access_token='));
    expect(authCookie).toBeDefined();
    expect(authCookie).toContain('HttpOnly');
    expect(authCookie).toContain('Path=/');
    expect(authCookie).toMatch(/SameSite=Lax/i);

    const dbUser = await prisma.user.findUniqueOrThrow({ where: { email: testEmail } });
    expect(dbUser.role).toBe(UserRole.CUSTOMER);
    expect(dbUser.dealershipId).toBeNull();
    expect(dbUser.passwordHash).not.toBe('SecurePassword@2026');
    expect(await bcrypt.compare('SecurePassword@2026', dbUser.passwordHash)).toBe(true);
  });

  it('AC2 — validates login credentials, enforces uniform anti-enumeration 401, and returns 409 on duplicate email or VIN', async () => {
    // 1. Valid login
    const validRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: DEMO_EMAILS.CUSTOMER_MINH,
        password: DEMO_DEFAULT_PASSWORD,
      })
      .expect(200);

    expect(validRes.body.user.email).toBe(DEMO_EMAILS.CUSTOMER_MINH);
    expect(validRes.body.user.passwordHash).toBeUndefined();
    expect(validRes.headers['set-cookie']).toBeDefined();

    // 2. Wrong password vs unknown email -> identical 401 errorCode & message
    const wrongPassRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: DEMO_EMAILS.CUSTOMER_MINH,
        password: 'WrongPassword@999',
      })
      .expect(401);

    const unknownEmailRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'nonexistent.account@example.com',
        password: 'WrongPassword@999',
      })
      .expect(401);

    expect(wrongPassRes.body.errorCode).toBe('INVALID_CREDENTIALS');
    expect(unknownEmailRes.body.errorCode).toBe('INVALID_CREDENTIALS');
    expect(wrongPassRes.body.message).toBe(unknownEmailRes.body.message);

    // 3. Duplicate email -> 409 EMAIL_ALREADY_EXISTS
    const dupEmailRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: DEMO_EMAILS.CUSTOMER_MINH,
        password: 'SecurePassword@2026',
        fullName: 'Duplicate User',
        phone: '0909888777',
      })
      .expect(409);
    expect(dupEmailRes.body.errorCode).toBe('EMAIL_ALREADY_EXISTS');

    // 4. Duplicate VIN -> 409 VEHICLE_ALREADY_EXISTS & atomic rollback of newly created user
    const rollbackEmail = `f2.rollback.${Date.now()}@example.com`;
    createdUserEmails.push(rollbackEmail);

    const dupVinRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: rollbackEmail,
        password: 'SecurePassword@2026',
        fullName: 'Rollback User',
        phone: '0909555444',
        initialVehicle: {
          vin: '1HGCM82633A004352', // Minh's seeded Honda CR-V VIN
          licensePlate: '51Z-000.01',
          make: 'Honda',
          model: 'CR-V',
          year: 2024,
          powertrain: PowertrainType.ICE,
        },
      })
      .expect(409);

    expect(dupVinRes.body.errorCode).toBe('VEHICLE_ALREADY_EXISTS');
    const rolledBackUser = await prisma.user.findUnique({ where: { email: rollbackEmail } });
    expect(rolledBackUser).toBeNull();
  });

  it('AC3 — authenticates GET /auth/me seamlessly via EITHER HttpOnly Cookie OR Authorization Bearer header', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: DEMO_EMAILS.CUSTOMER_MINH,
        password: DEMO_DEFAULT_PASSWORD,
      })
      .expect(200);

    const accessToken = loginRes.body.accessToken as string;
    const rawCookies = loginRes.headers['set-cookie'] as unknown as string[];
    const cookiePair = rawCookies[0].split(';')[0];

    // Mode 1: HttpOnly Cookie only (no Authorization header)
    const viaCookieRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', [cookiePair])
      .expect(200);

    expect(viaCookieRes.body.email).toBe(DEMO_EMAILS.CUSTOMER_MINH);
    expect(viaCookieRes.body.role).toBe(UserRole.CUSTOMER);
    expect(viaCookieRes.body.vehicles).toHaveLength(2);
    expect(viaCookieRes.body.passwordHash).toBeUndefined();

    // Mode 2: Authorization Bearer header only (no Cookie)
    const viaBearerRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(viaBearerRes.body.id).toBe(viaCookieRes.body.id);
    expect(viaBearerRes.body.vehicles).toHaveLength(2);

    // Mode 3: Unauthenticated or tampered token -> 401 UNAUTHORIZED
    const unauthRes = await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    expect(unauthRes.body.errorCode).toBe('UNAUTHORIZED');

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer tampered.jwt.token')
      .expect(401);
  });

  it('AC4 — clears session cookie idempotently on POST /auth/logout', async () => {
    const logoutRes = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', ['kss_access_token=expired.or.invalid.token'])
      .expect(200);

    expect(logoutRes.body).toEqual({ success: true });
    const setCookieHeader = logoutRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookieHeader).toBeDefined();
    expect(setCookieHeader?.[0]).toContain('kss_access_token=;');
    expect(setCookieHeader?.[0]).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  });

  it('AC5 — enforces @Roles(WORKSHOP_MANAGER): blocks CUSTOMER and SERVICE_ADVISOR with 403 FORBIDDEN_ROLE', async () => {
    const q7 = await prisma.dealership.findUniqueOrThrow({
      where: { code: DEALERSHIP_CODES.HCM_Q7 },
    });

    const [minhLogin, lanLogin, hungLogin] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: DEMO_EMAILS.CUSTOMER_MINH, password: DEMO_DEFAULT_PASSWORD }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: DEMO_EMAILS.ADVISOR_LAN, password: DEMO_DEFAULT_PASSWORD }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: DEMO_EMAILS.MANAGER_HUNG, password: DEMO_DEFAULT_PASSWORD }),
    ]);

    const customerForbidden = await request(app.getHttpServer())
      .get(`/api/v1/auth/scope/manager/${q7.id}`)
      .set('Authorization', `Bearer ${minhLogin.body.accessToken as string}`)
      .expect(403);
    expect(customerForbidden.body.errorCode).toBe('FORBIDDEN_ROLE');

    const advisorForbidden = await request(app.getHttpServer())
      .get(`/api/v1/auth/scope/manager/${q7.id}`)
      .set('Authorization', `Bearer ${lanLogin.body.accessToken as string}`)
      .expect(403);
    expect(advisorForbidden.body.errorCode).toBe('FORBIDDEN_ROLE');

    const managerAllowed = await request(app.getHttpServer())
      .get(`/api/v1/auth/scope/manager/${q7.id}`)
      .set('Authorization', `Bearer ${hungLogin.body.accessToken as string}`)
      .expect(200);
    expect(managerAllowed.body).toEqual({
      authorized: true,
      dealershipId: q7.id,
      role: UserRole.WORKSHOP_MANAGER,
    });
  });

  it('AC6 — enforces Dealership Isolation & Customer Ownership (Anti-IDOR)', async () => {
    const [q7, minhUser, thaoUser] = await Promise.all([
      prisma.dealership.findUniqueOrThrow({ where: { code: DEALERSHIP_CODES.HCM_Q7 } }),
      prisma.user.findUniqueOrThrow({
        where: { email: DEMO_EMAILS.CUSTOMER_MINH },
        include: { vehicles: true },
      }),
      prisma.user.findUniqueOrThrow({
        where: { email: DEMO_EMAILS.CUSTOMER_THAO },
        include: { vehicles: true },
      }),
    ]);

    // 1. Cross-Dealership Isolation: HCM_Q1 Manager attempting to operate on HCM_Q7 -> 403
    const q1ManagerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: DEMO_EMAILS.MANAGER_KHOA_Q1, password: DEMO_DEFAULT_PASSWORD })
      .expect(200);

    const crossBranchRes = await request(app.getHttpServer())
      .get(`/api/v1/auth/scope/manager/${q7.id}`)
      .set('Authorization', `Bearer ${q1ManagerLogin.body.accessToken as string}`)
      .expect(403);
    expect(crossBranchRes.body.errorCode).toBe('FORBIDDEN_DEALERSHIP_SCOPE');

    // 2. Customer Anti-IDOR: Customer Minh attempting to access Customer Thao's vehicle -> 403
    const minhLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: DEMO_EMAILS.CUSTOMER_MINH, password: DEMO_DEFAULT_PASSWORD })
      .expect(200);

    const idorAttemptRes = await request(app.getHttpServer())
      .get(`/api/v1/auth/scope/vehicles/${thaoUser.vehicles[0].id}`)
      .set('Authorization', `Bearer ${minhLogin.body.accessToken as string}`)
      .expect(403);
    expect(idorAttemptRes.body.errorCode).toBe('FORBIDDEN_RESOURCE_OWNERSHIP');

    // Positive control: Minh accessing Minh's own vehicle -> 200 OK
    const ownVehicleRes = await request(app.getHttpServer())
      .get(`/api/v1/auth/scope/vehicles/${minhUser.vehicles[0].id}`)
      .set('Authorization', `Bearer ${minhLogin.body.accessToken as string}`)
      .expect(200);
    expect(ownVehicleRes.body.id).toBe(minhUser.vehicles[0].id);
  });

  it('AC7 — supports 1-Click Demo Persona Switch when enabled and blocks with 403 when disabled', async () => {
    process.env.ENABLE_DEMO_PERSONA_SWITCH = 'true';

    const advisorSwitch = await request(app.getHttpServer())
      .post('/api/v1/auth/demo-login')
      .send({ persona: 'ADVISOR_LAN' })
      .expect(200);

    expect(advisorSwitch.body.user.email).toBe(DEMO_EMAILS.ADVISOR_LAN);
    expect(advisorSwitch.body.user.role).toBe(UserRole.SERVICE_ADVISOR);
    expect(advisorSwitch.body.user.dealership.code).toBe(DEALERSHIP_CODES.HCM_Q7);
    expect(advisorSwitch.headers['set-cookie']).toBeDefined();

    // Production guard: disable demo persona switch
    process.env.ENABLE_DEMO_PERSONA_SWITCH = 'false';

    const blockedSwitch = await request(app.getHttpServer())
      .post('/api/v1/auth/demo-login')
      .send({ persona: 'MANAGER_HUNG' })
      .expect(403);

    expect(blockedSwitch.body.errorCode).toBe('DEMO_SWITCH_DISABLED');
  });
});
