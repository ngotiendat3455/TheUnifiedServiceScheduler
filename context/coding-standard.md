# Engineering & Coding Standards

This document defines the coding, architectural, security, and UI standards for **The Unified Service Scheduler** (`NestJS` + `PostgreSQL` + `AWS Bedrock` + `Next.js`).

---

## 1. General TypeScript & Code Quality Standards

* **Strict TypeScript:**
  * `strict: true` enabled across both `NestJS` (`apps/api`) and `Next.js` (`apps/web`).
  * **No `any` types:** Use concrete types, generics, discriminated unions, or `unknown` with runtime narrowing (Zod / type guards).
  * Define explicit interfaces/types for all DTOs, service contracts, API responses, and UI props.
* **Naming Conventions:**
  * **React Components:** `PascalCase` (`WorkshopTimeline.tsx`, `BookingChatPanel.tsx`).
  * **Backend Classes (Controllers/Services/Modules):** `PascalCase` with NestJS suffixes (`AppointmentsController`, `BookingService`) inside `kebab-case` files (`appointments.controller.ts`, `booking.service.ts`).
  * **Functions & Variables:** `camelCase`.
  * **Constants & Env Keys:** `SCREAMING_SNAKE_CASE` (`MAX_BOOKING_HORIZON_DAYS`, `DEFAULT_SLOT_STEP_MINUTES`).
  * **Database Tables & Columns:** `snake_case` (`bay_daily_schedules`, `arrival_confirmation_status`).
  * **Types & Interfaces:** `PascalCase` without `I` prefix (exception: architectural DI port tokens such as `ChatOrchestratorPort`).
* **Clean Code Discipline:**
  * Keep functions focused on a single responsibility and under **50 lines** whenever practical.
  * No commented-out dead code or unused imports/variables.
  * No `console.log` in application code (use structured logger on Backend).

---

## 2. Backend Standards (`NestJS` + `PostgreSQL`)

### 2.1. Layered Module Architecture
* **Thin Controllers:** Controllers handle HTTP routing, status codes, Swagger metadata, and request/response DTO mapping only. Zero SQL or business rules in controllers.
* **Deterministic Domain Services:** Business rules (operating hours validation, skill conservation ranking, 4-way entity ownership checks, state transitions) live inside injectable NestJS services.
* **Validation at the Edge:** Validate every incoming `body`, `query`, and `param` using NestJS `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) or **Zod** schemas.

### 2.2. Database, Timezone & Concurrency Standards
* **Time & Interval Representation:**
  * Store all timestamps in PostgreSQL as `TIMESTAMPTZ` in **UTC**. Convert to the `Dealership.timezone` (IANA format, e.g., `Asia/Ho_Chi_Minh`) only when evaluating local operating hours or formatting display payloads.
  * Represent all appointments and shifts as **half-open intervals `[start_time, end_time)`** so back-to-back bookings (`09:00–11:00` followed by `11:00–13:00`) never collide.
* **ACID Transactions & Deadlock-Free Locking:**
  * Every state-mutating workflow (`createAppointment`, `cancelAppointment`, `reassignTechnician`, `markTechnicianSickLeave`) **must** execute inside a single database transaction.
  * Acquire row-level locks (`SELECT ... FOR UPDATE`) on daily roster rows (`bay_daily_schedules` first, `technician_daily_rosters` second) strictly ordered by primary key ascending (`ORDER BY id ASC`) to prevent deadlocks under high concurrency.
  * Maintain PostgreSQL `btree_gist` `EXCLUDE USING gist` constraints on `appointments` for both `service_bay_id` and `technician_id` (`WHERE status IN ('CONFIRMED', 'IN_PROGRESS')`) as a non-bypassable physical safety net.
* **Domain Error Mapping:**
  * Catch lock/exclusion violations (PostgreSQL SQLState `23P01` / serialization failures) and domain rule violations cleanly, mapping them to standard HTTP exceptions with structured machine-readable error codes:
    * `409 Conflict`: `SLOT_CONFLICT`, `NO_QUALIFIED_TECHNICIAN_AVAILABLE`, `NO_SERVICE_BAY_AVAILABLE`
    * `400 Bad Request`: `INVALID_TIME_WINDOW`, `VEHICLE_CUSTOMER_MISMATCH`, `OUTSIDE_OPERATING_HOURS`
    * `404 Not Found`: `ENTITY_NOT_FOUND`
  * Never leak raw SQL queries, table constraint names, or stack traces in HTTP responses.

### 2.3. OpenAPI & Observability
* Annotate all controllers and DTOs with `@nestjs/swagger` decorators (`@ApiOperation`, `@ApiResponse`, `@ApiProperty`) and provide an automated script (`npm run openapi:generate`) to export `openapi.yaml`.
* Use structured JSON logging (`nestjs-pino`) propagating `x-correlation-id` across HTTP requests, Bedrock sessions, and DB transactions.

---

## 3. LLM & AI Integration Standards (`AWS Bedrock` + `RAG`)

* **Port & Adapter Isolation:**
  * Define a clean `ChatOrchestratorPort` interface in NestJS with two implementations controlled via `CHAT_PROVIDER_MODE`:
    1. `BedrockAgentOrchestrator` (`BEDROCK_LIVE`): Connects to AWS Bedrock Agent Runtime using **Return of Control (ROC)**.
    2. `MockChatOrchestrator` (`MOCK` — default fallback): Deterministic local orchestrator so unit/integration tests and clean-machine evaluations run offline with zero AWS cost.
* **Zero Direct Persistence by AI:**
  * Bedrock Agent and RAG modules are strictly restricted to **intent extraction, service catalog consultation, and tool parameter preparation**.
  * Every Return-of-Control tool call (`lookupServiceCatalog`, `checkAvailability`, `createAppointment`, `cancelAppointment`) must validate its payload with Zod/DTOs and invoke the exact same NestJS `AvailabilityService` / `BookingService` used by REST endpoints.
* **Prompt Safety & Confirmation Guardrails:**
  * Wrap untrusted user chat messages inside XML tags (`<customer_message>...</customer_message>`) and never interpolate raw user strings into system instructions.
  * Enforce an explicit **Confirmation Gate**: `createAppointment` may only be invoked after availability has been presented and confirmed by the user in the active session.
  * Configure explicit timeouts (e.g., `10s`), bounded retries, and graceful fallback messages (`503` / friendly retry prompt) when calling AWS Bedrock APIs.
* **Transparent AI Grounding:**
  * Chat API responses must return structured `trace` metadata alongside the assistant reply (e.g., matched `serviceTypeCode`, `durationMinutes`, `requiredSkill`, and invoked tool names) so the UI can display verifiable reasoning to the user.

---

## 4. Frontend Standards (`Next.js` Showcase & Workshop Dashboard UI)

### 4.1. Usability & Domain Visual Hierarchy
* **Clarity over Polish:** Prioritize scannable operational clarity — bay rows, technician shift statuses, skill badges, and appointment blocks — without distracting animations.
* **AI Reasoning & Grounding Anchors:** In the AI Chat panel, visibly display the grounded recommendation card (`ServiceType`, `Duration`, `Required Skill`, and checked time window) returned by the backend trace so the customer/advisor can verify what is being booked before confirming.
* **Two-Tier Status Visibility (Receptionist Workflow):** Clearly distinguish primary resource lock state (`CONFIRMED`, `IN_PROGRESS`, `CANCELLED`) from the 1-hour operational check badge (`UNVERIFIED` vs. `VERIFIED`), with 1-click actions for Pre-Arrival Confirm or Cancel (instant slot release).
* **Clear Blocked & Exception States:** When an action or slot is unavailable (e.g., `409 Conflict`, bay in `MAINTENANCE`, technician on `SICK_LEAVE`, or technician missing `EV_HIGH_VOLTAGE` skill during `Re-assign`), show an explicit badge/reason explaining why.

### 4.2. React & Next.js App Router Rules
* **React:** Functional components only; custom hooks for reusable client state; single responsibility per component.
* **Next.js:**
  * **Server Components by default**; add `'use client'` only where interactivity, local state, or streaming chat hooks are needed.
  * Fetch initial dashboard/catalog data in Server Components from the **NestJS Backend** (`process.env.API_BASE_URL`, e.g., `http://localhost:3001/api/v1`).
  * Use **Server Actions** for clean mutations (booking form submit, cancel, arrival verify, sick-leave toggle, technician reassign) returning a consistent `{ success, data, error }` envelope.
  * Use Next.js **Route Handlers (`app/api/...`)** only when streaming SSE chat responses or proxying specialized headers to NestJS.

### 4.3. Tailwind CSS v4 (Strict CSS-First Configuration)
* **CRITICAL:** Use **Tailwind CSS v4** CSS-based configuration exclusively.
  * **DO NOT** create `tailwind.config.ts` or `tailwind.config.js` (legacy v3).
  * Configure all theme tokens inside `src/app/globals.css` using `@import "tailwindcss";` and the `@theme` directive with CSS custom properties.
  * No inline `style={{ ... }}` attributes except strictly dynamic timeline coordinates (e.g., calculated percentage width/left offset of `[start_time, end_time)` blocks on the daily grid).
  * Dark-mode-first operational dashboard palette with clean light-mode support.

```css
@import "tailwindcss";

@theme {
  --color-primary: #314ae9;
  --color-secondary: #13cfde;
  --color-tertiary: #35abff;
  --color-destructive: #e5240c;
  --color-background: #021337;
  --color-foreground: #f8fafc;
  --color-accent: #0f2347;
  --color-muted: #162a52;
  --color-muted-foreground: #94a3b8;
  --color-border: #1e3a6e;
}
```

### 4.4. Frontend File Organization
* **Pages:** `src/app/[route]/page.tsx`
* **Components:** `src/components/[feature]/ComponentName.tsx`
* **Server Actions:** `src/actions/[feature].ts`
* **Types:** `src/types/[feature].ts`
* **Lib / API Client / Utils:** `src/lib/[utility].ts`

---

## 5. Security, Environment & Operational Safeguards

* **Safe AI & Notification Modes:**
  * `CHAT_PROVIDER_MODE`: Defaults to `MOCK`. Must only call live AWS Bedrock endpoints when explicitly set to `BEDROCK_LIVE` with valid credentials.
  * `REMINDER_DISPATCH_MODE`: Defaults to `SANDBOX` (1-hour receptionist reminder alerts are logged/shown in UI only, preventing accidental external SMS/email dispatch during testing).
* **Authentication & Role Simulation (Scoped for Assignment):**
  * If lightweight staff endpoints require auth headers, use standard `Authorization: Bearer <token>` JWT or clean Persona Header / Role Guard (`VehicleOwner`, `ServiceAdvisor`, `WorkshopController`) clearly documented in Swagger. If passwords are stored, hash exclusively with `bcrypt` / `argon2`.
* **Zero Secret Exposure:**
  * `/health` endpoints, OpenAPI docs, logs, and client error payloads must never expose AWS credentials, JWT secrets, or raw `DATABASE_URL` strings.
  * Validate all environment variables at NestJS startup (`ConfigModule` + Zod validation) so missing/invalid configs fail fast with a clear message.
