# Current Active Feature Dashboard

* **Completed Features:**
  1. `F1` — [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F1-database-schema-and-seed.md) (`DONE` — 100% `AC1`–`AC6` green)
  2. `F2` — [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F2-auth-login-register.md) (`DONE` — 100% `AC1`–`AC7` green)
  3. `F3` — [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F3-core-availability-and-booking-engine.md) (`DONE` — 100% `AC1`–`AC8` + 20-way Concurrency green)
  4. `F4` — [F4-workshop-operations-and-rolling-scheduler.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F4-workshop-operations-and-rolling-scheduler.md) (`DONE` — 100% `AC1`–`AC7` green)
  5. `F5` — [F5-conversational-ai-booking-backend.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F5-conversational-ai-booking-backend.md) (`DONE` — 100% `AC1`–`AC8` + Terraform Validated green)
* **Next Active Feature:** `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Remaining Feature Specs:**
  6. `F6` — [F6-showcase-ui-observability-and-deliverables.md](file:///d:/AssignmentKeyloop/TheUnifiedServiceScheduler/context/features/F6-showcase-ui-observability-and-deliverables.md) (`SPEC_READY`)
* **Overall Status:** `ALL_BACKEND_MILESTONES_F1_TO_F5_COMPLETE — READY_FOR_F6_IMPLEMENTATION`
* **Tech Stack & Layout Locked:** `backend/` (`NestJS` + `Prisma 6` + `PostgreSQL 16 pgvector/btree_gist`) + `frontend/` (`Next.js` + `Tailwind v4`) + `AWS Bedrock Agent (Return of Control)`

---

## Completed Checklist for `F5 - Conversational AI Booking Backend`

- [x] Author complete Terraform IaC (`infra/terraform/`) for S3 Service Guides, Bedrock Guardrail (`PROMPT_ATTACK`, `GROUNDING=0.75`), IAM Least-Privilege Roles, and Unified Bedrock Agent (`RETURN_CONTROL`, `enable_agent_memory = false`), validated via `terraform init -backend=false && terraform validate`.
- [x] Implement `HybridRagService` (`0.7 * pgvector Cosine + 0.3 * PostgreSQL ts_rank_cd` with `vehiclePowertrain` pre-filter) and `npm run rag:ingest` (`1024-dim` Titan Embeddings v2 in live mode / deterministic L2-normalized local embeddings in `MOCK` mode).
- [x] Implement `ChatSafetyService` (Zod length/control-char sanitizer, `<customer_message>` XML delimiter escaping, prompt-injection defense logging `SYSTEM_BLOCK`, and `DB-Backed Booking Proof` scrubbing ungrounded `KLP-...` codes).
- [x] Implement `ChatToolExecutorService` with Zod tool validation, Server-Side Two-Turn `Confirmation Gate` (`turn_count > proposalTurn`), and automatic 3-slot recovery on `409 Conflict`.
- [x] Implement `BedrockAgentOrchestrator` (`RETURN_CONTROL` loop + `promptSessionAttributes` preserving static Agent Prompt Cache + cache telemetry extraction) and `MockChatOrchestrator` (`CHAT_PROVIDER_MODE=MOCK`), plus `POST /chat/messages`, `GET /chat/sessions/active`, and `POST /chat/sessions/new`.
- [x] Verify all 8 Acceptance Criteria (`AC1`–`AC8`) across unit and E2E suites (`45/45` total automated tests green).

---

## Blockers, AI Corrections & Trade-offs Log

* **AWS SDK v3 TypeScript Strict Type Corrections:** `tsc --noEmit` (`strict: true`) caught two subtle AWS SDK v3 type differences before runtime: (1) `@aws-sdk/client-bedrock-agent-runtime` types `returnControlInvocationResults` as `InvocationResultMember[]` rather than `ReturnControlInvocationResult[]`, and (2) `@aws-sdk/client-bedrock-runtime`'s `ApplyGuardrailCommand` expects `{ text: { text, qualifiers: ['grounding_source' | 'query' | 'guard_content'] } }` rather than top-level `groundingSource`/`query` keys. Fixed both cleanly against the installed SDK definitions.
* **Vietnamese Tokenization in PostgreSQL Full-Text + `pgvector` Hybrid RAG:** Using `plainto_tsquery` (`AND` conjunction) fails on natural Vietnamese chat sentences containing conversational words absent from technical manuals (e.g., `"đi"`, `"của"`, `"anh"`). Replaced with stopword-filtered `OR` (`|`) `to_tsquery('simple', ...)` + colloquial automotive synonym expansion (`"4 vạn"` $\rightarrow$ `"40.000 km"`, `"cá vàng"` $\rightarrow$ `"check engine"`) paired with `1024-dim` `pgvector` cosine similarity, achieving 100% Top-1 accuracy across `SG-01`..`SG-10`.
* **Midnight Rollover Proof on Rolling Roster Test (`00:49 AM`):** Crossing midnight from `2026-11-30` into `2026-12-01` during test execution triggered `syncRollingHorizon(60)` to genuinely append the new 60th horizon day (`+5` bay rows), proving the nightly rollover behavior in real time; pinned `referenceDate` across consecutive sync calls in `f1-schema-and-seed.db-spec.ts` so idempotency assertions remain deterministic across midnight boundaries.

---

## Next Immediate Steps (`F6 — Thin Next.js Showcase UI, Observability & Final Deliverables`)

1. **F6.1 (`/` Customer Portal in `frontend/`):** Implement Global Persona Switch TopBar, Vehicle Selector Strip, AI Chat Panel (with `[SG-xx]` Citation Pills, `ProposalGroundingCard` Confirmation Gate, Agent Trace drawer, and F5 reload restore), Traditional Slot Wizard, and Live *My Appointments* Sidebar using Tailwind CSS v4.
2. **F6.2 (`/dashboard` Live Workshop Operations Board in `frontend/`):** Implement KPI Strip, Dual-Track Gantt Timeline (`08:00–17:00` Bays & Technicians + intraday `Block Time` overlays), Receptionist 1h Pre-Arrival Queue, and Manager `AWAITING_REASSIGNMENT` Manual Re-assign / Reschedule modals.
3. **F6.3 (Observability & Final Handover Pack):** Add `x-correlation-id` structured JSON logging + `/api/v1/metrics`, export `openapi.yaml`, write `scripts/demo-harness.ts`, `docs/system-design.md`, and `README.md` (*AI Collaboration Narrative*).
