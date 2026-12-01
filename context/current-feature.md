# Current Active Feature Dashboard

* **Completed Features (6/6 Full Delivery):**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F1-database-schema-and-seed.md) (`DONE` — 100% `AC1`–`AC6` green)
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`DONE` — 100% `AC1`–`AC7` green)
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`DONE` — 100% `AC1`–`AC8` + 20-way Concurrency green)
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`DONE` — 100% `AC1`–`AC7` green)
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`DONE` — 100% `AC1`–`AC8` + Terraform Validated green)
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`DONE` — 100% `AC1`–`AC5` green)
* **Overall Status:** `ALL_MILESTONES_F1_TO_F6_COMPLETED — READY_FOR_DEMO_AND_SUBMISSION`
* **Tech Stack & Layout Locked:** `backend/` (`NestJS 11` + `Prisma 6` + `PostgreSQL 16 pgvector/btree_gist`) + `frontend/` (`Next.js 15` + `Tailwind v4`) + `infra/terraform/` (`AWS Bedrock Agent RETURN_CONTROL`)

---

## Completed Checklist for `F6 - Showcase UI, Observability & Deliverables`

- [x] Implement `ObservabilityModule` (`nestjs-pino` structured JSON logs with secret redaction, `CorrelationIdMiddleware` echoing `x-correlation-id` on every response, and `GET /api/v1/metrics` tracking booking counters, transaction lock durations, and AI token cache telemetry).
- [x] Export live OpenAPI 3.0 contract (`openapi.yaml`, 33 paths) via `npm run openapi:export` and build 4-scenario `npm run demo:harness` (`backend/scripts/demo-harness.ts`) + `docs/curl-examples.md`.
- [x] Clean stale template artifacts from `frontend/`, configure Tailwind CSS v4 (`@import "tailwindcss";` + `@theme` in `globals.css`, zero `tailwind.config.*`), and add EN-default i18n context (`EN / VI` toggle in TopBar).
- [x] Implement Screen 1 (`/` — Unified Customer Booking Portal): `GlobalPersonaTopBar`, `VehicleSelectorStrip`, `BookingChatPanel` (persistent F5 reload, `[SG-xx]` citations, `ProposalGroundingCard`, Agent Trace), `TraditionalBookingWizard` (powertrain guard + real-time slot grid), and `MyAppointmentsSidebar`.
- [x] Implement Screen 2 (`/dashboard` — Live Workshop Operations Board): `OperationsKpiStrip`, `WorkshopGanttTimeline` (`08:00–17:00` Service Bays + Technicians + Block Time overlays), `AwaitingReassignmentPanel`, `PreArrivalQueuePanel`, `ReassignmentModal`, `CreateBlockTimeModal`, and `WalkInBookingModal`.
- [x] Author `docs/system-design.md` and `README.md` (Quick Start `< 5 min` + AI Collaboration Narrative).
- [x] Verify full clean build & test gate across backend (`47/47` tests green) and frontend (`tsc --noEmit`, `next lint`, `next build` all green).

---

## Blockers, AI Corrections & Trade-offs Log (F6)

* **`ts-node` vs. `tsx` for NestJS CLI Scripts (`openapi:export` & `demo:harness`):** Running `tsx` (`esbuild`) strips TypeScript `emitDecoratorMetadata`, causing `NestFactory.create(AppModule)` to fail silently on constructor DI metadata. Switching `openapi:export` and `demo:harness` to `ts-node` preserved `design:paramtypes` cleanly.
* **`pino-http` `genReqId` Strict Typing:** `tsc --noEmit` rejected `genReqId` returning `string | undefined`; updated `ObservabilityModule` to return `crypto.randomUUID()` as the fallback `ReqId`.
* **English-Default UI with `EN / VI` i18n Toggle:** Standardized all Next.js UI components to English by default with a lightweight `I18nProvider` toggle (`EN / VI`) in `GlobalPersonaTopBar`, removing bilingual parenthetical labels.
