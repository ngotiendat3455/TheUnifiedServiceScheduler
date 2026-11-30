# Current Active Feature Dashboard

* **Completed Features:**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F1-database-schema-and-seed.md) (`DONE` — 100% `AC1`–`AC6` green)
* **Next Active Feature:** `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`SPEC_READY`)
* **Remaining Feature Specs:**
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`SPEC_READY`)
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`SPEC_READY`)
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`SPEC_READY`)
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`SPEC_READY`)
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Overall Status:** `F1_COMPLETED — READY_FOR_F2_IMPLEMENTATION`
* **Tech Stack & Layout Locked:** `backend/` (`NestJS` + `Prisma 6` + `PostgreSQL 16 pgvector/btree_gist`) + `frontend/` (`Next.js` + `Tailwind v4`) + `AWS Bedrock Agent (Return of Control)`

---

## Completed Checklist for `F1 - Database Schema & Seed`

- [x] Apply Design Thinking to align Workshop Service Scope (`service_types`) with Chatbot RAG (`service_guidelines` + `rag_document_chunks`) so `F5` requires zero schema changes.
- [x] Author full technical specification in `context/features/F1-database-schema-and-seed.md`.
- [x] User review & sign-off on `F1` specification and `backend/` + `frontend/` repository structure.
- [x] Initialize workspace infrastructure (`backend/`, `frontend/`, `docker-compose.yml`, `.env.example`, root `package.json`).
- [x] Create Prisma schema + SQL migration (`20261130160000_init_f1_schema_and_invariants`) with `pgcrypto`, `btree_gist`, `vector`, exclusion constraints (`excl_no_bay_double_booking`, `excl_no_tech_double_booking`), and composite 4-way relational FKs.
- [x] Implement idempotent 60-day Rolling Roster generator (`syncRollingHorizon`) & Scenario-Driven Seed script (including 10 `docs/service-guides/SG-*.md` Markdown guides and 30 `rag_document_chunks`).
- [x] Write & run PostgreSQL schema invariant integration tests (`AC1` – `AC6`) + timezone unit tests (`10/10` passing).

---

## Blockers, AI Corrections & Trade-offs Log

* **Repository Structure Alignment (`backend/` + `frontend/`):** Detected an existing `frontend/` Next.js workspace in root while earlier specs referenced `apps/api` and `apps/web`. Clarified with developer and standardized on `backend/` + `frontend/` across scripts and context docs.
* **Prisma Relation Modeling vs. PostgreSQL Composite Nullable FKs:** In `resource_blocks` (`Table 4`), `service_bay_id` and `technician_id` are mutually exclusive nullable columns (`chk_resource_block_single_target`) paired with non-null `dealership_id`. Modeling optional multi-column relations with mixed nullability in `schema.prisma` triggers Prisma schema validation errors, whereas modeling single-column relations in `schema.prisma` and enforcing composite `MATCH SIMPLE` FKs (`fk_resource_block_bay_dealership`, `fk_resource_block_tech_dealership`) + `appointments` 4-way composite FKs directly in `migration.sql` keeps Prisma Client ergonomic while enforcing 100% physical DB integrity.
* **Design Decision (Service Scope vs. RAG Alignment):** Prevented future drift between `F1` (Database) and `F5` (AI Chatbot) by introducing a bounded 6-service catalog (including a `45-min GENERAL_DIAGNOSTICS` fallback for ambiguous symptoms), 10 structured `docs/service-guides/SG-*.md` files, and pre-chunked `rag_document_chunks` with generated `tsvector` GIN + `vector(1024)` HNSW indexes.
* **Design Refinement (`AWAITING_REASSIGNMENT` + Intraday `Block Time`):** Included `'AWAITING_REASSIGNMENT'` inside both `btree_gist` exclusion `WHERE` clauses so healthy remaining resources remain physically locked while awaiting Workshop Manager reassignment.

---

## Next Immediate Steps (`F2 — Auth Login / Register & Persona RBAC`)

1. Implement `AuthModule` in `backend/src/auth/` (`POST /auth/register`, `POST /auth/login`, `POST /auth/demo-login`, `POST /auth/logout`, `GET /auth/me`) with `HttpOnly Cookie` + `Dual-Token Extractor` (`Cookie` + `Bearer`).
2. Add Global `JwtAuthGuard`, `@Public()`, `@Roles()`, `RolesGuard`, and `@CurrentUser()` decorators.
3. Write and run automated integration/e2e tests for `F2` (`AC1`–`AC7`).
