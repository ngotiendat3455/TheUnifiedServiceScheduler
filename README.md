# The Unified Service Scheduler

A production-grade B2B2C automotive service scheduling platform built with **NestJS**, **PostgreSQL 16** (`btree_gist` + `pgvector`), **Next.js 15** (Tailwind CSS v4), and **AWS Bedrock Agent** (`Return of Control` + `Hybrid RAG`).

It solves dealership **Overbooking** and **Skill Mismatch** by enforcing all **7 Non-Negotiable Domain Invariants** physically at the database layer and transactionally inside NestJS, while supporting dual booking channels (Traditional Time-Slot Picker + Conversational AI Service Advisor).

---

## Architecture Highlights

* **Backend Core (`backend/`):** Modular NestJS 11 API with strict TypeScript (`strict: true`), Zod environment validation, Dual-Token JWT authentication (`HttpOnly` Cookie + `Bearer` header), ordered `SELECT ... FOR UPDATE` locks, `Skill Conservation` technician ranking, `AWAITING_REASSIGNMENT` exception handling, post-commit async email dispatch (Mailpit / Sandbox), nightly 60-day rolling roster scheduling, and `nestjs-pino` observability.
* **PostgreSQL 16 Physical Guardrails:** Enforces half-open `[start_time, end_time)` intervals via `EXCLUDE USING gist` (`23P01`) for both `service_bay_id` and `technician_id`, plus 4-way relational integrity (`Customer + Vehicle + ServiceBay + Technician`) via composite foreign keys (`23503`).
* **Conversational AI & Terraform IaC (`infra/terraform/`):** Single Unified AWS Bedrock Agent (`RETURN_CONTROL` Action Group + Bedrock Guardrail + S3 Service Guides) paired with local `pgvector` HNSW + PostgreSQL `tsvector` Hybrid RAG and a Two-Turn Server-Side Confirmation Gate. Runs in `CHAT_PROVIDER_MODE=MOCK` out of the box with **$0 AWS cost** for offline evaluation.
* **Showcase Console (`frontend/`):** Thin Next.js 15 App Router UI with Tailwind CSS v4 featuring:
  * **Unified Customer Booking Portal (`/`):** 1-Click Persona Switch, Vehicle Selector, AI Chat with `[SG-xx]` citations & `ProposalGroundingCard`, Traditional Time-Slot Wizard with powertrain guards, and live *My Appointments* sidebar.
  * **Workshop Operations Board (`/dashboard`):** Daily KPIs, Dual-Track Gantt Timeline (`08:00–17:00`) for Service Bays & Technicians, intraday `Block Time` overlays, 1-hour Pre-Arrival Queue, and `AWAITING_REASSIGNMENT` Manual Reassignment / Reschedule workflows.

---

## Clean-Machine Quick Start (< 5 Minutes)

### Prerequisites
* **Node.js** `>= 20` (tested on `v24.16.0`)
* **Docker & Docker Compose**
* **Environment file (`.env`):** Copy `.env.example` to `.env` (`cp .env.example .env`, or `copy .env.example .env` in Windows CMD). Default values run **100% offline** with `CHAT_PROVIDER_MODE="MOCK"` (`$0` AWS cost) and `EMAIL_DISPATCH_MODE="SMTP"` (delivering emails to Mailpit). To switch to live AWS Bedrock (`BEDROCK_LIVE`), follow [docs/runbook.md](./docs/runbook.md).

### Option A — Full-Stack Single-Command Docker Boot (Recommended)
```bash
cp .env.example .env
docker compose up --build -d
```
This single command starts and health-checks all 4 services together:
* **PostgreSQL 16 (`kss-postgres`):** `localhost:5432` (`pgvector` + `btree_gist`)
* **Mailpit (`kss-mailpit`):** `http://localhost:8025` (Web inbox) / `localhost:1025` (SMTP)
* **NestJS Backend (`kss-backend`):** `http://localhost:3001/api/v1` (Swagger: `http://localhost:3001/api/docs`) — automatically runs `prisma migrate deploy`, `prisma/seed.ts` (60-day rolling roster), and `prisma/rag-ingest.ts` on startup.
* **Next.js Frontend (`kss-frontend`):** `http://localhost:3000` (`/` Customer Portal & `/dashboard` Workshop Operations Board)

### Option B — Local Hybrid Dev (DB + Mailpit in Docker, Apps via Node)
```bash
cp .env.example .env
docker compose up -d postgres mailpit
npm install --prefix backend
npm install --prefix frontend
npm run db:setup
npm run rag:ingest

# Terminal 1 — NestJS Backend (http://localhost:3001/api/v1 | Swagger: http://localhost:3001/api/docs)
npm run dev:api

# Terminal 2 — Next.js Showcase UI (http://localhost:3000)
npm run dev:web
```
> `npm run db:setup` applies the `btree_gist` / `pgvector` SQL migrations, seeds 2 dealerships (`HCM_Q7`, `HCM_Q1`), 5 bays, 6 technicians with tiered skills, 6 service packages, 10 Service Guides (`docs/service-guides/SG-01..10.md`), 5 demo accounts (with 3 exposed as 1-Click Persona Switch buttons in the UI), and generates 60 days of bay schedules & technician rosters in under 25 seconds.

### Demo Credentials (Swagger UI / API)
The Web UI provides a **1-Click Persona Switch** in the top bar (`ENABLE_DEMO_PERSONA_SWITCH="true"`). To test directly via **Swagger UI** (`http://localhost:3001/api/docs`) or `curl`, use password `Password@123`:
* **Customer (Honda CR-V ICE + VinFast VF8 EV):** `minh.nguyen@example.com`
* **Service Advisor (`HCM_Q7`):** `lan.le@keyloop-demo.vn`
* **Workshop Manager (`HCM_Q7`):** `hung.tran@keyloop-demo.vn`

---

## Automated Verification & Scripts

> **Prerequisite:** Ensure `.env` exists and PostgreSQL is running and seeded (either Option A is running, or `docker compose up -d postgres && npm run db:setup`) before running `test:db`, `test:e2e`, or `demo:harness`.

| Command | Description |
| :--- | :--- |
| `npm run typecheck:api` | Strict TypeScript check (`tsc --noEmit`) on NestJS backend |
| `npm run test` | Unit tests (timezone math, dual-JWT extractor, continuous interval sweep, AI safety) |
| `npm run test:db` | PostgreSQL physical invariant tests (`23P01` GiST, `23503` composite FKs, idempotent 60-day sync) |
| `npm run test:e2e` | Full E2E suite across `F2`–`F6` including 20-way concurrency stress test (`1x 201 + 19x 409`) |
| `npm run demo:harness` | End-to-end verification harness exercising all 4 core demo scenarios |
| `npm run openapi:export` | Exports fresh OpenAPI 3.0 contract to [openapi.yaml](./openapi.yaml) |
| `npm run build:api` / `npm run build:web` | Production builds for NestJS and Next.js |

---

## Documentation & Deliverables
* **System Design Document:** [docs/system-design.md](./docs/system-design.md)
* **Operations & AWS Bedrock Runbook:** [docs/runbook.md](./docs/runbook.md)
* **OpenAPI Contract:** [openapi.yaml](./openapi.yaml)
* **cURL Verification Guide:** [docs/curl-examples.md](./docs/curl-examples.md)
* **Terraform AWS Bedrock IaC:** [infra/terraform/](./infra/terraform/)

---

## AI Collaboration Narrative

This repository was built using structured AI-assisted engineering grounded in explicit context specifications ([context/project-overview.md](./context/project-overview.md), [context/coding-standard.md](./context/coding-standard.md), [context/ai-interaction.md](./context/ai-interaction.md), and feature specs `F1`–`F6`). Rather than allowing unconstrained code generation, every feature followed a strict dependency-ordered verification loop (`Schema/Invariants -> Domain Services -> REST/OpenAPI -> Automated Tests -> Thin UI`), with concrete human-guided corrections and real test catches captured along the way:

1. **Prisma Relation Modeling vs. Nullable Composite Foreign Keys (`F1`):**
   Initial schema planning surfaced a subtle mismatch in `resource_blocks`: `service_bay_id` and `technician_id` are mutually exclusive nullable columns paired with a non-null `dealership_id`. Defining optional multi-column relations in `schema.prisma` fails Prisma validation, so we kept ergonomic single-column relations in Prisma while enforcing composite `MATCH SIMPLE` foreign keys (`fk_resource_block_bay_dealership`, `fk_resource_block_tech_dealership`) and 4-way composite FKs on `appointments` directly inside the PostgreSQL SQL migration.
2. **NestJS Pipe Execution Order Caught by E2E Security Test (`F2`):**
   When implementing `POST /auth/register`, attaching a route-level `ValidationPipe` (`forbidNonWhitelisted: false`) was expected to strip privilege-escalation fields (`role`, `dealershipId`). E2E test `AC1` immediately caught that NestJS runs the global `ValidationPipe` (`forbidNonWhitelisted: true`) *before* route pipes, rejecting the request with `400`. We resolved this cleanly using `StripRegistrationExtrasInterceptor` (interceptors execute before pipes in the NestJS lifecycle) while keeping strict global whitelisting active everywhere else.
3. **Lock Hierarchy Over `Serializable` Isolation Under 20-Way Load (`F3`):**
   Evaluating high concurrency (`AC5` & `AC6`) highlighted that PostgreSQL `Serializable` isolation aborts non-conflicting transactions on separate bays with `40001`. Switching to `ReadCommitted` combined with explicit deterministic row locking (`bay_daily_schedules` ordered by `id ASC` $\rightarrow$ `technician_daily_rosters` ordered by `id ASC` `FOR UPDATE`) plus `btree_gist` exclusion constraints produced zero deadlocks under 20-way mixed load and exact `1x 201 + 19x 409` under single-resource contention.
4. **CommonJS vs. ESM Package Resolution & Midnight Horizon Rollover (`F4` & `F5`):**
   Installing `@nestjs/schedule` unpinned pulled `v12` (ESM-only), breaking Jest CommonJS E2E execution until pinned to `@nestjs/schedule@^5.0.1`. Similarly, running the test suite across `00:00` midnight (`2026-11-30` $\rightarrow$ `2026-12-01`) caused `syncRollingHorizon(60)` to genuinely append the new 60th day during `F1 AC6`, leading us to pin an explicit `referenceDate` inside idempotency tests.
5. **AWS SDK v3 Strict Type Alignment & Vietnamese Hybrid RAG (`F5`):**
   Strict `tsc --noEmit` verification caught two AWS SDK v3 typing mismatches (`InvocationResultMember[]` in `@aws-sdk/client-bedrock-agent-runtime` and `qualifiers: ['grounding_source', 'query', 'guard_content']` in `ApplyGuardrailCommand`). In addition, `plainto_tsquery` (`AND` semantics) failed on conversational Vietnamese prompts containing stop words absent from technical manuals; introducing stopword filtering, colloquial automotive synonym expansion (`"4 vạn"` $\rightarrow$ `"40.000 km"`), and `1024-dim` `pgvector` cosine similarity yielded 100% Top-1 guide accuracy across `SG-01`..`SG-10`.
6. **UI Language Consistency & Cookie Propagation (`F6`):**
   Following developer review, the Next.js UI was standardized to English by default with a built-in `EN / VI` i18n context toggle, and Server Actions / Route Handlers (`/api/chat`) were wired to persist and forward the `HttpOnly` JWT cookie seamlessly across `localhost:3000` and `localhost:3001`.
