# Current Active Feature Dashboard

* **Completed Features:**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F1-database-schema-and-seed.md) (`DONE` — 100% `AC1`–`AC6` green)
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`DONE` — 100% `AC1`–`AC7` green)
* **Next Active Feature:** `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`SPEC_READY`)
* **Remaining Feature Specs:**
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`SPEC_READY`)
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`SPEC_READY`)
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`SPEC_READY`)
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Overall Status:** `F1_AND_F2_COMPLETED — READY_FOR_F3_IMPLEMENTATION`
* **Tech Stack & Layout Locked:** `backend/` (`NestJS` + `Prisma 6` + `PostgreSQL 16 pgvector/btree_gist`) + `frontend/` (`Next.js` + `Tailwind v4`) + `AWS Bedrock Agent (Return of Control)`

---

## Completed Checklist for `F2 - Auth Login / Register & Persona RBAC`

- [x] Implement `DualJwtExtractor` (`HttpOnly Cookie` first, fallback to `Authorization: Bearer <token>`) with unit tests (`dual-jwt.extractor.spec.ts`).
- [x] Implement Global `JwtAuthGuard` (supporting `@Public()` with graceful optional token parsing), `@Roles()`, `RolesGuard`, `@CurrentUser()`, and `GlobalExceptionFilter`.
- [x] Implement `AccessControlService` enforcing Dealership Branch Isolation (`FORBIDDEN_DEALERSHIP_SCOPE`) and Customer Resource Ownership (`FORBIDDEN_RESOURCE_OWNERSHIP`).
- [x] Implement `AuthService` & `AuthController` (`POST /auth/register`, `POST /auth/login`, `POST /auth/demo-login`, `POST /auth/logout`, `GET /auth/me`) with `bcrypt` hashing, constant-time anti-enumeration comparison, and atomic initial vehicle creation.
- [x] Configure `cookie-parser`, CORS (`credentials: true`), global `ValidationPipe`, and Swagger OpenAPI documentation (`bootstrap.ts`).
- [x] Write and verify full automated E2E suite (`backend/test/f2-auth-rbac.e2e-spec.ts` — `7/7` `AC1`–`AC7` passing).

---

## Blockers, AI Corrections & Trade-offs Log

* **NestJS Request Lifecycle Correction (`GlobalPipe` vs. `RoutePipe` on `POST /auth/register`):** Initially attached a method-level `@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false }))` on `POST /auth/register` expecting it to override `app.useGlobalPipes(new ValidationPipe({ forbidNonWhitelisted: true }))` when an attacker injects `role: 'WORKSHOP_MANAGER'`. E2E test `AC1` caught that NestJS runs Global Pipes *before* Route Pipes, returning `400` before reaching the route pipe. Fixed cleanly by introducing `StripRegistrationExtrasInterceptor` (`Interceptors` execute *before* `Pipes` in NestJS), sanitizing unexpected privilege-escalation keys on `POST /auth/register` while keeping strict `forbidNonWhitelisted: true` active globally across all endpoints.
* **Optional Auth Context on `@Public()` Routes:** Designed `JwtAuthGuard` so `@Public()` routes ignore missing/expired cookies (keeping `POST /auth/logout` idempotent for `AC4`), while still populating `req.user` if a valid token is present — enabling `GET /api/v1/availability` in `F3` to unlock same-hour `WALK_IN` slots when called by authenticated Staff.
* **Repository Structure Alignment (`backend/` + `frontend/`):** Standardized on `backend/` + `frontend/` across scripts and context docs.
* **Prisma Relation Modeling vs. PostgreSQL Composite Nullable FKs:** Enforced composite `MATCH SIMPLE` FKs on `resource_blocks` and 4-way composite FKs on `appointments` directly in `migration.sql` while keeping ergonomic relations in `schema.prisma`.

---

## Next Immediate Steps (`F3 — Core Availability & Concurrency Booking Engine`)

1. Implement Master Catalog & Vehicle APIs (`GET /dealerships`, `GET /service-types`, `GET /vehicles/my`, `POST /vehicles`).
2. Implement `AvailabilityService` (continuous `[start, end)` window sweep across `bay_daily_schedules`, `technician_daily_rosters`, `appointments`, and `resource_blocks` with powertrain & horizon checks).
3. Implement `BookingService` (`POST /appointments`, `GET /appointments`, `GET /appointments/:id`, `PATCH /appointments/:id/cancel`) with ordered `SELECT ... FOR UPDATE` locks, Skill Conservation ranking, and post-commit async email dispatch (`@nestjs/event-emitter` + `nodemailer` / Mailpit).
4. Write and execute Unit, Integration, and 20-way Concurrency Stress Tests (`AC1`–`AC8` of `F3`).
