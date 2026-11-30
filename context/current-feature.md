# Current Active Feature Dashboard

* **Active Feature:** `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md)
* **Ready Feature Specs (Complete 6/6 Suite):**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md) (`SPEC_READY`)
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/context/features/F2-auth-login-register.md) (`SPEC_READY`)
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/context/features/F3-core-availability-and-booking-engine.md) (`SPEC_READY`)
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`SPEC_READY`)
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/context/features/F5-conversational-ai-booking-backend.md) (`SPEC_READY`)
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Overall Status:** `ALL_SPECS_COMPLETE — READY_FOR_F1_IMPLEMENTATION`
* **Tech Stack Locked:** `NestJS` + `PostgreSQL 16 (Prisma + Raw GiST SQL Migration)` + `Next.js (Tailwind v4)` + `AWS Bedrock Agent (Return of Control)`

---

## Checklist for `F1 - Database Schema & Seed`

- [x] Apply Design Thinking to align Workshop Service Scope (`service_types`) with Chatbot RAG (`service_guidelines`) so `F4` requires zero schema changes.
- [x] Author full technical specification in `context/features/F1-database-schema-and-seed.md`.
- [ ] User review & sign-off on `F1` specification.
- [ ] Initialize Monorepo structure (`apps/api`, `apps/web`, `docker-compose.yml`, `.env.example`).
- [ ] Create Prisma schema + SQL migration with `btree_gist` exclusion constraints & composite 4-way relational FKs.
- [ ] Implement idempotent 60-day Rolling Roster generator & Scenario-Driven Seed script (including RAG guidelines Markdown export).
- [ ] Write & run PostgreSQL schema invariant integration tests (`AC1` – `AC6`).

---

## Blockers, AI Corrections & Trade-offs Log

* **Design Decision (Service Scope vs. RAG Alignment):** Prevented future drift between `F1` (Database) and `F4` (AI Chatbot) by introducing a bounded 6-service catalog (including a `45-min GENERAL_DIAGNOSTICS` fallback for ambiguous customer symptoms) and a `service_guidelines` table with a strict foreign key to `service_types` plus `is_bookable_online = false` rules for out-of-scope bodywork/tuning requests.
* **Design Decision (DB-Level 4-Way Integrity):** Added composite `UNIQUE (id, customer_id)` on `vehicles` and `UNIQUE (id, dealership_id)` on `service_bays` and `technicians` so `appointments` enforces Invariant #5 physically via composite foreign keys alongside `EXCLUDE USING gist` overlap constraints.
* **Design Refinement (`AWAITING_REASSIGNMENT` + Intraday `Block Time`):** Refined exception handling so an appointment is only `CONFIRMED` while all 3 conditions (Open Bay + Qualified On-Duty Tech + No Conflict/Block) hold. If a technician takes sick leave or an intraday `resource_blocks` (`Block Time`) overlaps an existing booking, the booking downgrades to `AWAITING_REASSIGNMENT` (preserving the lock on its remaining healthy resource) until the Workshop Manager manually reassigns a valid replacement or reschedules/cancels it.
* **FinOps & AI Architecture Decision (`100% Unified Bedrock Agent` + SQL Context over `SESSION_SUMMARY`):** Consolidated the chat pipeline into a single Unified AWS Bedrock Agent (`RETURN_CONTROL` with 4 tools including `searchServiceGuides` backed by `Titan Embeddings v2` + `pgvector`), enabled short-term `bedrock_session_id` (`TTL = 15m`), and replaced paid 30-day `bedrock_memory_id` (`SESSION_SUMMARY`) with deterministic `$0` SQL customer/vehicle profile injection in `promptSessionAttributes`.

---

## Next Immediate Steps

1. Confirm `F1` specification with developer (verify the 6 seeded `ServiceTypes`, `powertrain` guard, and Prisma + SQL migration setup).
2. Begin scaffolding Docker PostgreSQL + `apps/api` database layer and run `AC1`–`AC6` verification tests.
