# Current Active Feature Dashboard

* **Completed Features:**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F1-database-schema-and-seed.md) (`DONE` — 100% `AC1`–`AC6` green)
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`DONE` — 100% `AC1`–`AC7` green)
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`DONE` — 100% `AC1`–`AC8` + 20-way Concurrency green)
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`DONE` — 100% `AC1`–`AC7` green)
* **Next Active Feature:** `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`SPEC_READY`)
* **Remaining Feature Specs:**
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`SPEC_READY`)
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Overall Status:** `F1_THROUGH_F4_COMPLETED — READY_FOR_F5_IMPLEMENTATION`
* **Tech Stack & Layout Locked:** `backend/` (`NestJS` + `Prisma 6` + `PostgreSQL 16 pgvector/btree_gist`) + `frontend/` (`Next.js` + `Tailwind v4`) + `AWS Bedrock Agent (Return of Control)`

---

## Completed Checklist for `F4 - Workshop Operations Backend & Rolling Scheduler`

- [x] Implement `GET /api/v1/operations/dashboard/daily` returning KPIs, `bayRows` + `resourceBlocks`, `technicianRows` + `resourceBlocks`, `preArrivalQueue`, and `awaitingReassignmentQueue`.
- [x] Implement Intraday `Block Time` APIs (`POST /operations/resource-blocks`, `DELETE /operations/resource-blocks/:id`) with atomic downgrade of overlapping `CONFIRMED` bookings to `AWAITING_REASSIGNMENT` while holding remaining healthy resources.
- [x] Implement Daily Roster & Schedule Exception APIs (`PATCH /operations/rosters/technicians/:rosterId`, `PATCH /operations/technicians/:id/active`, `PATCH /operations/schedules/bays/:scheduleId`, `POST /operations/holidays` with `409 HAS_ACTIVE_APPOINTMENTS` guard).
- [x] Implement Appointment Lifecycle & Manual Re-assign APIs (`GET /appointments/:id/replacement-options`, `POST /appointments/:id/reassign` with `3-Pillar Re-Confirmation Gate` & `400 SKILL_MISMATCH`, `POST /appointments/:id/reschedule` locking old & new dates in `id ASC` order, `PATCH /appointments/:id/verify-arrival`, `PATCH /appointments/:id/status`).
- [x] Implement `RollingRosterScheduler` (`@Cron('0 5 0 * * *')`, `OnApplicationBootstrap`, and `POST /operations/rosters/sync`).
- [x] Verify all 7 Acceptance Criteria (`AC1`–`AC7`) in `backend/test/f4-workshop-operations.e2e-spec.ts` (`36/36` total backend automated tests passing).

---

## Blockers, AI Corrections & Trade-offs Log

* **`@nestjs/schedule` CommonJS vs. ESM Compatibility:** Running `npm install @nestjs/schedule` unpinned resolved to `@nestjs/schedule@12.x` (ESM-only), causing Jest's CommonJS runtime to fail on `export * from './enums/index.js'`. Pinning `@nestjs/schedule@^5.0.1` matched `@nestjs/common@^11.0.11` CommonJS cleanly across both Jest and `nest build`.
* **After-Hours Demo & Test Evaluation of `preArrivalQueue`:** Recognized at `23:00` local time that a strict `now .. now + 90m` filter would always return an empty `preArrivalQueue` when recording demos or running tests outside `08:00–17:00` operating hours. Designed `getDailyDashboard` to enforce the live `[-15m, +90m]` window during active workshop hours, support an explicit `?referenceTime=` ISO query parameter for exact 1-hour-ahead deterministic testing (`AC6`), and show the selected day's `CONFIRMED + UNVERIFIED` queue when inspecting future dates or after hours.
* **Deadlock-Free Cross-Date Rescheduling:** In `AppointmentLifecycleService.rescheduleAppointment`, locking `bay_daily_schedules` where `work_date IN (oldDate, newDate) ORDER BY bds.id ASC` followed by `technician_daily_rosters` (`ORDER BY tdr.id ASC`) preserves the exact global lock DAG across multi-day moves.

---

## Next Immediate Steps (`F5 — Conversational AI Booking Backend`)

1. Implement `ChatOrchestratorPort` with `BedrockAgentOrchestrator` (`RETURN_CONTROL` with 4 tools: `searchServiceGuides`, `checkSlotAvailability`, `createConfirmedAppointment`, `cancelMyAppointment`) and `MockChatOrchestrator` (`CHAT_PROVIDER_MODE=MOCK`).
2. Implement Hybrid Vector + Full-Text RAG Service (`Titan Embeddings v2` `1024-dim` + `pgvector` HNSW + PostgreSQL `tsvector` BM25 fallback) and `npm run rag:ingest`.
3. Implement Input Sanitizer (`<customer_message>` XML wrapping), Server-Side `Confirmation Gate` (`turn_count > proposalTurn`), Output Validation (`DB-Backed Booking Proof`), `chat_sessions` / `chat_messages` persistence, and Terraform IaC (`infra/terraform/`).
4. Write and execute automated tests for `F5` (including prompt-injection & confirmation-gate adversarial tests).
