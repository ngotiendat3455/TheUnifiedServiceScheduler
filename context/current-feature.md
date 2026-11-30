# Current Active Feature Dashboard

* **Completed Features:**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F1-database-schema-and-seed.md) (`DONE` — 100% `AC1`–`AC6` green)
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`DONE` — 100% `AC1`–`AC7` green)
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`DONE` — 100% `AC1`–`AC8` + 20-way Concurrency green)
* **Next Active Feature:** `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`SPEC_READY`)
* **Remaining Feature Specs:**
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`SPEC_READY`)
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`SPEC_READY`)
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Overall Status:** `F1_F2_F3_COMPLETED — READY_FOR_F4_IMPLEMENTATION`
* **Tech Stack & Layout Locked:** `backend/` (`NestJS` + `Prisma 6` + `PostgreSQL 16 pgvector/btree_gist`) + `frontend/` (`Next.js` + `Tailwind v4`) + `AWS Bedrock Agent (Return of Control)`

---

## Completed Checklist for `F3 - Core Availability & Concurrency Booking Engine`

- [x] Implement Master Catalog & Vehicle APIs (`GET /dealerships`, `GET /service-types`, `GET /vehicles/my`, `POST /vehicles`).
- [x] Implement pure interval & allocation engine (`interval-allocation.engine.ts` + unit tests) enforcing continuous `[start, end)` availability, Skill Conservation (`skillsCount ASC`), and Least-Loaded tie-breaking.
- [x] Implement `AvailabilityService` & `GET /api/v1/availability` with powertrain compatibility checks, 30-day horizon validation, and staff walk-in advance rules.
- [x] Implement `BookingService` & `AppointmentsController` (`POST /appointments`, `GET /appointments`, `GET /appointments/:id`, `PATCH /appointments/:id/cancel`) with `ReadCommitted` ACID transaction + strict `FOR UPDATE OF bds` (`id ASC`) -> `FOR UPDATE OF tdr` (`id ASC`) lock hierarchy + PostgreSQL `23P01` physical safety net.
- [x] Implement post-commit async `EmailNotificationService` (`SANDBOX` & `SMTP` / Mailpit) with bounded exponential backoff retries and complete fault isolation.
- [x] Verify all 8 Acceptance Criteria (`AC1`–`AC8`) including 20-way race-condition stress test (`1x 201 + 19x 409`) and 20-way mixed multi-service load test (`0` deadlocks).

---

## Blockers, AI Corrections & Trade-offs Log

* **Concurrency Isolation Choice (`ReadCommitted + Explicit Ordered SELECT FOR UPDATE` vs. `Serializable`):** Under 20-way concurrent mixed bookings (`AC6`), PostgreSQL `Serializable` aborts non-conflicting transactions on different bays with `40001 (serialization_failure)`. Using `ReadCommitted` paired with `SELECT ... FROM bay_daily_schedules ... ORDER BY bds.id ASC FOR UPDATE OF bds` followed by `SELECT ... FROM technician_daily_rosters ... ORDER BY tdr.id ASC FOR UPDATE OF tdr` (plus `maxWait: 10_000` on Prisma `$transaction`) serializes same-day dealership allocation cleanly in strict DAG order: `0` deadlocks (`40P01`), `0` false serialization aborts when multiple bays/techs are open, and exact `1x 201 + 19x 409` when competing for the last EV technician (`AC5`).
* **Clean Teardown of Nodemailer Transport (`OnModuleDestroy`):** Added `this.transporter.close()` inside `EmailNotificationService.onModuleDestroy()` to release idle SMTP sockets cleanly when NestJS shuts down in E2E tests.
* **NestJS Request Lifecycle Correction (`GlobalPipe` vs. `RoutePipe` on `POST /auth/register`):** Handled via `StripRegistrationExtrasInterceptor` before global `ValidationPipe`.

---

## Next Immediate Steps (`F4 — Workshop Operations Backend & Rolling Scheduler`)

1. Implement `GET /api/v1/operations/dashboard/daily` aggregating KPIs, `bayRows`, `technicianRows`, `preArrivalQueue`, and `awaitingReassignmentQueue`.
2. Implement Intraday `Block Time` APIs (`POST /operations/resource-blocks`, `DELETE /operations/resource-blocks/:id`) and Roster/Status APIs (`PATCH /operations/rosters/technicians/:id`, `PATCH /operations/schedules/bays/:id`) that automatically transition overlapping `CONFIRMED` bookings to `AWAITING_REASSIGNMENT`.
3. Implement Receptionist & Manager Appointment Operations (`PATCH /appointments/:id/verify-arrival`, `PATCH /appointments/:id/status`, `GET /appointments/:id/replacement-options`, `POST /appointments/:id/reassign`, `POST /appointments/:id/reschedule`).
4. Implement `RollingRosterScheduler` (`@nestjs/schedule` `@Cron('0 5 0 * * *')` + `OnApplicationBootstrap` + `POST /operations/rosters/sync`) and full `F4` integration tests.
