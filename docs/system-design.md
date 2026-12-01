# System Design Document — The Unified Service Scheduler

## 1. Executive Summary & Problem Statement

**The Unified Service Scheduler** is a B2B2C automotive after-sales scheduling platform designed for car dealerships and multi-bay service centers. It replaces error-prone manual whiteboards and spreadsheets with an **ACID-compliant, physically constrained booking engine** paired with a **Conversational AI Service Advisor** (`AWS Bedrock Agent` + `Hybrid pgvector RAG`).

The system guarantees two foundational operational outcomes while enforcing **7 Non-Negotiable Domain Invariants**:
1. **Zero Overbooking:** No `ServiceBay` or `Technician` can ever be double-booked across any overlapping `[start_time, end_time)` window — enforced both via ordered transactional row locking (`SELECT ... FOR UPDATE`) and physically inside PostgreSQL via `btree_gist` exclusion constraints (`23P01`).
2. **Zero Skill Mismatch:** Services requiring specialized certifications (such as `EV_HIGH_VOLTAGE` for electric/hybrid battery diagnostics) are only allocated to certified, on-duty technicians, and incompatible powertrain requests (e.g., engine oil change on a pure EV) are rejected cleanly.

---

## 2. High-Level Architecture

```mermaid
flowchart TB
    subgraph ClientLayer["Client Layer (Next.js 15 + Tailwind CSS v4 / Swagger / cURL)"]
        CustomerPortal["Customer Portal (/): AI Chat + Time-Slot Wizard + My Bookings"]
        WorkshopBoard["Workshop Operations Board (/dashboard): Dual-Track Gantt + Queues"]
        ChatProxy["Next.js Route Handler (/api/chat) Cookie-to-Bearer Proxy"]
    end

    subgraph NestBackend["NestJS Backend Core (Port 3001 — Deterministic Boundary)"]
        Guards["Global JwtAuthGuard (Dual Cookie/Bearer) + RolesGuard + CorrelationId"]
        CatalogSvc["CatalogService (Dealerships, ServiceTypes, Vehicles)"]
        AvailSvc["AvailabilityService (Continuous [start, end) Sweep)"]
        BookSvc["BookingService & LifecycleService (Ordered Locks + Reassign + Reschedule)"]
        OpsSvc["OperationsService (Block Time, Rosters, Rolling 60-Day Cron)"]
        ChatSvc["ChatService (Sanitizer + Confirmation Gate + Output Proof)"]
        RagSvc["HybridRagService (0.7 Cosine pgvector + 0.3 BM25 tsvector)"]
        MetricsSvc["Observability (nestjs-pino JSON + /api/v1/metrics + Mailpit Events)"]
    end

    subgraph AWSCloud["AWS Managed AI Layer (Terraform IaC — Pluggable)"]
        BedrockAgent["Unified Bedrock Agent (RETURN_CONTROL + Guardrail + Prompt Cache)"]
        TitanEmbed["Amazon Titan Text Embeddings v2 (1024-dim)"]
        S3Guides["Private S3 Bucket (10 Canonical SG-*.md Guides)"]
    end

    subgraph PostgresDB["PostgreSQL 16 (pgvector + btree_gist + pgcrypto)"]
        Master["Master Tables: dealerships, users, vehicles, service_bays, technicians, service_types"]
        OpsTables["4 Core Tables: bay_daily_schedules, technician_daily_rosters, appointments, resource_blocks"]
        RagChatTables["RAG & Chat Persistence: service_guidelines, rag_document_chunks, chat_sessions, chat_messages"]
    end

    CustomerPortal --> ChatProxy --> Guards
    CustomerPortal --> Guards
    WorkshopBoard --> Guards

    Guards --> CatalogSvc & AvailSvc & BookSvc & OpsSvc & ChatSvc
    ChatSvc --> RagSvc
    ChatSvc -- "CHAT_PROVIDER_MODE=BEDROCK_LIVE" --> BedrockAgent
    BedrockAgent -- "RETURN_CONTROL Tools" --> ChatSvc
    RagSvc --> TitanEmbed
    S3Guides -. "Canonical Source" .-> RagSvc

    AvailSvc & BookSvc & OpsSvc --> OpsTables
    CatalogSvc --> Master
    RagSvc & ChatSvc --> RagChatTables
    BookSvc --> MetricsSvc
```

---

## 3. Data Flow & Concurrency Control

### 3.1. Continuous Availability Lookup (`GET /api/v1/availability`)
1. Validates `dealershipId`, `serviceTypeId`, `date` (`YYYY-MM-DD`), and optional `vehicleId` (`powertrain` compatibility check + `30-day` booking horizon).
2. Executes 4 indexed queries for the target local date:
   - `bay_daily_schedules` (`bay_status = 'OPEN'`, active bays).
   - `technician_daily_rosters` (`attendance_status IN ('SCHEDULED', 'ON_DUTY')`, active technicians possessing `service_type.required_skill`).
   - Active `appointments` (`status IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS')`).
   - Active `resource_blocks` (`is_active = true`).
3. Sweeps candidate start timestamps every `slot_step_minutes` (`30 min`), enforcing `NOW() + 120m` lead time for customers (or `NOW()` for walk-in staff), and retains only windows `[slotStart, slotEnd)` where at least **1 Bay** and **1 qualified Technician** are continuously free.

### 3.2. Atomic Booking & Deadlock-Free Lock Hierarchy (`POST /api/v1/appointments`)
To guarantee **Invariant #6 (Concurrency Atomicity)** under parallel load without deadlocks (`40P01`):
1. **Transaction Start (`ReadCommitted`):** Compute `end_time = start_time + duration_minutes`.
2. **Lock Step 1:** `SELECT ... FROM bay_daily_schedules WHERE dealership_id = $1 AND work_date = $2 ORDER BY id ASC FOR UPDATE OF bds`.
3. **Lock Step 2:** `SELECT ... FROM technician_daily_rosters WHERE dealership_id = $1 AND work_date = $2 ORDER BY id ASC FOR UPDATE OF tdr`.
4. **In-Lock Allocation & Skill Conservation:** Re-read active `appointments` & `resource_blocks`, select the least-loaded open bay and rank eligible technicians by **`cardinality(skills) ASC`** (preserving rare `EV_HIGH_VOLTAGE` specialists for EV jobs) $\rightarrow$ **`booked_minutes ASC`** $\rightarrow$ **`technician_id ASC`**.
5. **Physical Safety Net (`GiST` + Composite FKs):** `INSERT INTO appointments` is guarded by:
   - `fk_appointment_vehicle_owner`, `fk_appointment_bay_dealership`, `fk_appointment_tech_dealership` (`23503` if cross-dealership or wrong customer).
   - `excl_no_bay_double_booking` & `excl_no_tech_double_booking` (`EXCLUDE USING gist` over `tstzrange(start_time, end_time, '[)')` where `status IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS')` $\rightarrow$ `23P01` mapped cleanly to `409 Conflict`).
6. **Post-Commit Side Effects:** Only after PostgreSQL `COMMIT` succeeds does `BookingService` emit `@OnEvent('appointment.confirmed', { async: true })` so SMTP/Mailpit latency or outages never block or roll back bookings.

### 3.3. Exception Handling & `AWAITING_REASSIGNMENT` State Machine
* **Intraday Block Time (`resource_blocks`):** Allows advisors/managers to block e.g. `13:30–15:30` on `Bay #1` without closing the entire day.
* **Partial Resource Hold:** When a technician takes `SICK_LEAVE` or a `resource_blocks` entry overlaps an existing `CONFIRMED` appointment, that appointment downgrades to **`AWAITING_REASSIGNMENT`** (`reassignment_reason` populated). Because `AWAITING_REASSIGNMENT` remains inside the `GiST` exclusion filter, its remaining healthy resource (e.g., `Bay #1`) stays protected until a Manager performs manual `POST /appointments/:id/reassign` (validated against all 3 pillars + `400 SKILL_MISMATCH`), `POST /appointments/:id/reschedule`, or `PATCH /appointments/:id/cancel`.

---

## 4. Technology Stack & Architecture Justifications

| Layer | Selection | Technical Justification |
| :--- | :--- | :--- |
| **Backend Core** | **NestJS 11 (TypeScript strict)** | Clean modular DI boundaries, `ValidationPipe` edge sanitization, `@nestjs/swagger` for live OpenAPI export, `@nestjs/schedule` for nightly rolling rosters, and `@nestjs/event-emitter` for post-commit emails. |
| **Database & ORM** | **PostgreSQL 16 (`pgvector` + `btree_gist`) + Prisma 6** | Prisma provides typed queries while custom SQL migrations enforce physical `EXCLUDE USING gist` overlap bans, composite 4-way FKs, `HNSW` vector indexes, and `GIN` `tsvector` FTS indexes. |
| **AI & RAG** | **Unified AWS Bedrock Agent (`RETURN_CONTROL`)** | Avoids AWS Lambda VPC tunneling problems when running NestJS locally/in private networks; keeps 100% of DB mutations inside NestJS behind Zod validation and a Two-Turn Confirmation Gate. |
| **Thin Showcase UI** | **Next.js 15 App Router + Tailwind CSS v4** | Server Components + Server Actions propagate `HttpOnly` JWT cookies cleanly across `/` (AI Chat + Time-Slot Wizard) and `/dashboard` (Dual-Track Gantt Operations Board). |

---

## 5. FinOps, Prompt Caching & Observability Strategy

### 5.1. Conversational AI FinOps Tradeoffs
* **Unified Single-Agent Architecture + Prompt Caching:** Keeping `agent-instructions.txt` and `workshop-actions.openapi.yaml` static at the start of the agent prompt (`> 1,024` tokens) while placing dynamic customer vehicles, current date, and pending proposals inside `sessionState.promptSessionAttributes` maximizes Bedrock Prompt Cache hits across multi-step `RETURN_CONTROL` loops.
* **`$0` SQL Long-Term Context vs. `SESSION_SUMMARY`:** `enable_agent_memory` defaults to `false` in Terraform. Instead of paying ~25% extra tokens for Bedrock's 30-day summarization memory, NestJS injects the customer's permanent vehicle list and recent dealership from PostgreSQL into `promptSessionAttributes` at `$0` LLM cost.
* **Offline Evaluator Mode (`CHAT_PROVIDER_MODE=MOCK`):** Runs the exact same PostgreSQL `pgvector` + `tsvector` RAG queries, XML escaping, Confirmation Gate, and `BookingService` transactions with zero AWS credentials required.

### 5.2. Observability
* **Correlation ID Propagation:** `CorrelationIdMiddleware` assigns or forwards `x-correlation-id` on every HTTP request and echoes it on every response (including `GlobalExceptionFilter` error responses).
* **Structured JSON Logging (`nestjs-pino`):** Redacts `authorization`, `cookie`, `set-cookie`, `password`, and `passwordHash`.
* **Operational Metrics (`GET /api/v1/metrics`):** Tracks `booking_attempts_total` (by channel and result), `booking_tx_duration_ms`, `bedrock_invocation_latency_ms`, and `ai_token_telemetry_total` (`cacheWriteInputTokens`, `cacheReadInputTokens`).

---

## 6. Business Assumptions
1. **Standard Workshop Hours:** `08:00–17:00` local dealership timezone (`Asia/Ho_Chi_Minh`), discretized into `30-minute` start steps (`slot_step_minutes = 30`).
2. **Half-Open Interval Convention `[start_time, end_time)`:** Back-to-back bookings (`09:00–11:00` followed by `11:00–13:00`) are permitted on the same bay and technician without buffer collisions.
3. **Booking Windows:** Customers book `2 hours` (`MIN_CUSTOMER_ADVANCE_MINUTES = 120`) to `30 days` (`MAX_BOOKING_HORIZON_DAYS = 30`) ahead; `RollingRosterScheduler` maintains `60 days` (`ROLLING_ROSTER_HORIZON_DAYS = 60`) of bay schedules and technician rosters non-destructively.
4. **Pre-Arrival Verification:** Appointments start in `CONFIRMED` + `UNVERIFIED` and transition to `VERIFIED` after the receptionist's 1-hour check-in call, or `CANCELLED` to release capacity immediately.
5. **Bounded Online Catalog:** Ambiguous vehicle symptoms route to `GENERAL_DIAGNOSTICS` (45 min); multi-day collision bodywork (`SG-08`) and illegal modifications (`SG-09`) are rejected from automated bay booking.

---

## 7. GenAI Usage During Design & Implementation
GenAI was used as an engineering collaborator governed by persistent specification files under `context/` (`project-overview.md`, `coding-standard.md`, `ai-interaction.md`, and `F1`–`F6` feature specs). Every design decision and AI-generated module was verified against real PostgreSQL 16 integration tests, 20-way concurrency stress tests, Terraform validation, and strict TypeScript compilation, with deviations and fixes captured in `context/current-feature.md` (summarized in `README.md`).
