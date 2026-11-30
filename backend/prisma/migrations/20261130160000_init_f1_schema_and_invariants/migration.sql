-- =============================================================================
-- Feature F1: Complete PostgreSQL 16 Schema, Extensions, Composite 4-Way FKs,
-- GiST Overlap Exclusion Constraints, and Hybrid RAG Vector/FTS Indexes
-- =============================================================================

-- 1. Required Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 2. Enum Types
CREATE TYPE "user_role" AS ENUM ('CUSTOMER', 'SERVICE_ADVISOR', 'WORKSHOP_MANAGER');
CREATE TYPE "powertrain_type" AS ENUM ('ICE', 'HYBRID', 'EV');
CREATE TYPE "skill_code" AS ENUM (
  'GENERAL_MAINTENANCE',
  'BRAKE_CHASSIS',
  'AC_ELECTRICAL',
  'DIAGNOSTICS',
  'EV_HIGH_VOLTAGE'
);
CREATE TYPE "guideline_category" AS ENUM ('MILEAGE_SCHEDULE', 'SYMPTOM_GUIDE', 'WORKSHOP_POLICY');
CREATE TYPE "bay_daily_status" AS ENUM ('OPEN', 'MAINTENANCE', 'CLOSED_HOLIDAY');
CREATE TYPE "roster_attendance_status" AS ENUM ('SCHEDULED', 'ON_DUTY', 'SICK_LEAVE', 'OFF');
CREATE TYPE "appointment_status" AS ENUM (
  'CONFIRMED',
  'AWAITING_REASSIGNMENT',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);
CREATE TYPE "resource_block_type" AS ENUM ('MAINTENANCE', 'STAFF_UNAVAILABLE', 'BREAK');
CREATE TYPE "arrival_confirmation_status" AS ENUM ('UNVERIFIED', 'VERIFIED');
CREATE TYPE "booking_channel" AS ENUM ('WEB', 'AI_CHAT', 'WALK_IN');

-- =============================================================================
-- Group A: Master Data & Service Guidelines (9 Physical Tables)
-- =============================================================================

-- 1. dealerships
CREATE TABLE "dealerships" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" VARCHAR(32) NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "address" TEXT NOT NULL,
  "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  "default_open_time" TIME(0) NOT NULL DEFAULT '08:00:00'::time,
  "default_close_time" TIME(0) NOT NULL DEFAULT '17:00:00'::time,
  "slot_step_minutes" INTEGER NOT NULL DEFAULT 30,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "dealerships_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dealerships_code_key" UNIQUE ("code"),
  CONSTRAINT "chk_dealership_slot_step" CHECK ("slot_step_minutes" > 0 AND "slot_step_minutes" <= 120),
  CONSTRAINT "chk_dealership_hours" CHECK ("default_close_time" > "default_open_time")
);

-- 2. dealership_holidays
CREATE TABLE "dealership_holidays" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dealership_id" UUID NOT NULL,
  "holiday_date" DATE NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "dealership_holidays_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dealership_holidays_dealership_id_holiday_date_key" UNIQUE ("dealership_id", "holiday_date"),
  CONSTRAINT "dealership_holidays_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 3. users
CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "email" VARCHAR(255) NOT NULL,
  "password_hash" VARCHAR(255) NOT NULL,
  "full_name" VARCHAR(150) NOT NULL,
  "phone" VARCHAR(32) NOT NULL,
  "role" "user_role" NOT NULL DEFAULT 'CUSTOMER',
  "dealership_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "users_email_key" UNIQUE ("email"),
  CONSTRAINT "users_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "chk_user_role_dealership_scope"
    CHECK (
      ("role" = 'CUSTOMER' AND "dealership_id" IS NULL)
      OR ("role" <> 'CUSTOMER' AND "dealership_id" IS NOT NULL)
    )
);

-- 4. vehicles
CREATE TABLE "vehicles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "customer_id" UUID NOT NULL,
  "vin" VARCHAR(17) NOT NULL,
  "license_plate" VARCHAR(20) NOT NULL,
  "make" VARCHAR(64) NOT NULL,
  "model" VARCHAR(64) NOT NULL,
  "year" INTEGER NOT NULL,
  "powertrain" "powertrain_type" NOT NULL DEFAULT 'ICE',
  "current_mileage_km" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vehicles_vin_key" UNIQUE ("vin"),
  CONSTRAINT "vehicles_license_plate_key" UNIQUE ("license_plate"),
  CONSTRAINT "vehicles_id_customer_id_key" UNIQUE ("id", "customer_id"),
  CONSTRAINT "vehicles_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chk_vehicle_year" CHECK ("year" >= 1980 AND "year" <= 2100),
  CONSTRAINT "chk_vehicle_mileage" CHECK ("current_mileage_km" >= 0)
);

CREATE INDEX "vehicles_customer_id_idx" ON "vehicles"("customer_id");

-- 5. service_bays
CREATE TABLE "service_bays" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dealership_id" UUID NOT NULL,
  "bay_code" VARCHAR(32) NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "service_bays_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_bays_dealership_id_bay_code_key" UNIQUE ("dealership_id", "bay_code"),
  CONSTRAINT "service_bays_id_dealership_id_key" UNIQUE ("id", "dealership_id"),
  CONSTRAINT "service_bays_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 6. technicians
CREATE TABLE "technicians" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dealership_id" UUID NOT NULL,
  "employee_code" VARCHAR(32) NOT NULL,
  "full_name" VARCHAR(150) NOT NULL,
  "skills" "skill_code"[] NOT NULL,
  "default_shift_start" TIME(0) NOT NULL DEFAULT '08:00:00'::time,
  "default_shift_end" TIME(0) NOT NULL DEFAULT '17:00:00'::time,
  "working_days_mask" INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5,6}'::integer[],
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "technicians_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "technicians_dealership_id_employee_code_key" UNIQUE ("dealership_id", "employee_code"),
  CONSTRAINT "technicians_id_dealership_id_key" UNIQUE ("id", "dealership_id"),
  CONSTRAINT "technicians_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chk_technician_has_skills" CHECK (cardinality("skills") > 0),
  CONSTRAINT "chk_technician_shift_hours" CHECK ("default_shift_end" > "default_shift_start")
);

CREATE INDEX "idx_technicians_skills_gin" ON "technicians" USING GIN ("skills");

-- 7. service_types
CREATE TABLE "service_types" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" VARCHAR(64) NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "description" TEXT NOT NULL,
  "duration_minutes" INTEGER NOT NULL,
  "required_skill" "skill_code" NOT NULL,
  "compatible_powertrains" "powertrain_type"[] NOT NULL DEFAULT '{ICE,HYBRID,EV}'::"powertrain_type"[],
  "estimated_price_vnd" BIGINT NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "service_types_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_types_code_key" UNIQUE ("code"),
  CONSTRAINT "chk_service_duration_minutes" CHECK ("duration_minutes" > 0 AND "duration_minutes" <= 480),
  CONSTRAINT "chk_service_price_non_negative" CHECK ("estimated_price_vnd" >= 0),
  CONSTRAINT "chk_service_has_powertrains" CHECK (cardinality("compatible_powertrains") > 0)
);

-- 8a. service_guidelines
CREATE TABLE "service_guidelines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "guide_id" VARCHAR(20) NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "category" "guideline_category" NOT NULL,
  "content_markdown" TEXT NOT NULL,
  "compatible_powertrains" "powertrain_type"[] NOT NULL DEFAULT '{ICE,HYBRID,EV}'::"powertrain_type"[],
  "is_bookable_online" BOOLEAN NOT NULL DEFAULT true,
  "recommended_service_type_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "service_guidelines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_guidelines_guide_id_key" UNIQUE ("guide_id"),
  CONSTRAINT "service_guidelines_slug_key" UNIQUE ("slug"),
  CONSTRAINT "service_guidelines_recommended_service_type_id_fkey"
    FOREIGN KEY ("recommended_service_type_id") REFERENCES "service_types"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "chk_guideline_grounding"
    CHECK (
      ("is_bookable_online" = true AND "recommended_service_type_id" IS NOT NULL)
      OR ("is_bookable_online" = false OR "category" = 'WORKSHOP_POLICY')
    )
);

-- 8b. rag_document_chunks (Hybrid Vector + Full-Text Search for F5)
CREATE TABLE "rag_document_chunks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "guideline_id" UUID NOT NULL,
  "chunk_index" INTEGER NOT NULL,
  "section_heading" VARCHAR(200) NOT NULL,
  "chunk_text" TEXT NOT NULL,
  "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "embedding" vector(1024),
  "search_vector" tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce("section_heading", '') || ' ' || coalesce("chunk_text", ''))
  ) STORED,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "rag_document_chunks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rag_document_chunks_guideline_id_chunk_index_key" UNIQUE ("guideline_id", "chunk_index"),
  CONSTRAINT "rag_document_chunks_guideline_id_fkey"
    FOREIGN KEY ("guideline_id") REFERENCES "service_guidelines"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "idx_rag_chunks_embedding_hnsw"
  ON "rag_document_chunks" USING hnsw ("embedding" vector_cosine_ops);

CREATE INDEX "idx_rag_chunks_search_vector_gin"
  ON "rag_document_chunks" USING GIN ("search_vector");

-- =============================================================================
-- Group B: Operational & Transactional Core (4 Tables)
-- =============================================================================

-- 9. Table 1 — bay_daily_schedules
CREATE TABLE "bay_daily_schedules" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dealership_id" UUID NOT NULL,
  "service_bay_id" UUID NOT NULL,
  "work_date" DATE NOT NULL,
  "open_time" TIMESTAMPTZ(6) NOT NULL,
  "close_time" TIMESTAMPTZ(6) NOT NULL,
  "bay_status" "bay_daily_status" NOT NULL DEFAULT 'OPEN',
  "notes" VARCHAR(255),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "bay_daily_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bay_daily_schedules_service_bay_id_work_date_key" UNIQUE ("service_bay_id", "work_date"),
  CONSTRAINT "bay_daily_schedules_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "bay_daily_schedules_service_bay_id_fkey"
    FOREIGN KEY ("service_bay_id") REFERENCES "service_bays"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_bay_schedule_bay_dealership"
    FOREIGN KEY ("service_bay_id", "dealership_id") REFERENCES "service_bays"("id", "dealership_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chk_bay_schedule_valid_window" CHECK ("close_time" > "open_time")
);

CREATE INDEX "bay_daily_schedules_dealership_id_work_date_idx"
  ON "bay_daily_schedules"("dealership_id", "work_date");

-- 10. Table 2 — technician_daily_rosters
CREATE TABLE "technician_daily_rosters" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dealership_id" UUID NOT NULL,
  "technician_id" UUID NOT NULL,
  "work_date" DATE NOT NULL,
  "shift_start" TIMESTAMPTZ(6) NOT NULL,
  "shift_end" TIMESTAMPTZ(6) NOT NULL,
  "attendance_status" "roster_attendance_status" NOT NULL DEFAULT 'SCHEDULED',
  "absence_reason" VARCHAR(255),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "technician_daily_rosters_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "technician_daily_rosters_technician_id_work_date_key" UNIQUE ("technician_id", "work_date"),
  CONSTRAINT "technician_daily_rosters_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "technician_daily_rosters_technician_id_fkey"
    FOREIGN KEY ("technician_id") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_tech_roster_tech_dealership"
    FOREIGN KEY ("technician_id", "dealership_id") REFERENCES "technicians"("id", "dealership_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chk_tech_roster_valid_window" CHECK ("shift_end" > "shift_start")
);

CREATE INDEX "technician_daily_rosters_dealership_id_work_date_idx"
  ON "technician_daily_rosters"("dealership_id", "work_date");

-- 11. Table 3 — appointments (Enforces Physical Invariants #1, #2, #5, #6, #7)
CREATE TABLE "appointments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "booking_reference" VARCHAR(20) NOT NULL,
  "dealership_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "service_bay_id" UUID NOT NULL,
  "technician_id" UUID NOT NULL,
  "service_type_id" UUID NOT NULL,
  "start_time" TIMESTAMPTZ(6) NOT NULL,
  "end_time" TIMESTAMPTZ(6) NOT NULL,
  "status" "appointment_status" NOT NULL DEFAULT 'CONFIRMED',
  "reassignment_reason" VARCHAR(255),
  "arrival_confirmation_status" "arrival_confirmation_status" NOT NULL DEFAULT 'UNVERIFIED',
  "booking_channel" "booking_channel" NOT NULL DEFAULT 'WEB',
  "customer_notes" TEXT,
  "cancelled_reason" VARCHAR(255),
  "cancelled_at" TIMESTAMPTZ(6),
  "verified_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "appointments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointments_booking_reference_key" UNIQUE ("booking_reference"),
  CONSTRAINT "appointments_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointments_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointments_vehicle_id_fkey"
    FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointments_service_bay_id_fkey"
    FOREIGN KEY ("service_bay_id") REFERENCES "service_bays"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointments_technician_id_fkey"
    FOREIGN KEY ("technician_id") REFERENCES "technicians"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointments_service_type_id_fkey"
    FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE,

  -- Physical Enforcement of Invariant #5 (4-Way Relational Integrity):
  CONSTRAINT "fk_appointment_vehicle_owner"
    FOREIGN KEY ("vehicle_id", "customer_id") REFERENCES "vehicles"("id", "customer_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fk_appointment_bay_dealership"
    FOREIGN KEY ("service_bay_id", "dealership_id") REFERENCES "service_bays"("id", "dealership_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fk_appointment_tech_dealership"
    FOREIGN KEY ("technician_id", "dealership_id") REFERENCES "technicians"("id", "dealership_id") ON DELETE RESTRICT ON UPDATE CASCADE,

  -- Physical Window Check:
  CONSTRAINT "chk_appointment_valid_window" CHECK ("end_time" > "start_time")
);

-- Physical Enforcement of Invariants #1, #6, #7 (Zero ServiceBay Double-Booking on Half-Open [start, end)):
ALTER TABLE "appointments"
  ADD CONSTRAINT "excl_no_bay_double_booking"
  EXCLUDE USING gist (
    "service_bay_id" WITH =,
    tstzrange("start_time", "end_time", '[)') WITH &&
  )
  WHERE ("status" IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS'));

-- Physical Enforcement of Invariants #2, #6, #7 (Zero Technician Double-Booking on Half-Open [start, end)):
ALTER TABLE "appointments"
  ADD CONSTRAINT "excl_no_tech_double_booking"
  EXCLUDE USING gist (
    "technician_id" WITH =,
    tstzrange("start_time", "end_time", '[)') WITH &&
  )
  WHERE ("status" IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS'));

CREATE INDEX "appointments_dealership_id_start_time_idx"
  ON "appointments"("dealership_id", "start_time");

CREATE INDEX "appointments_customer_id_start_time_idx"
  ON "appointments"("customer_id", "start_time");

-- 12. Table 4 — resource_blocks (Intraday Block Time)
CREATE TABLE "resource_blocks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dealership_id" UUID NOT NULL,
  "service_bay_id" UUID,
  "technician_id" UUID,
  "start_time" TIMESTAMPTZ(6) NOT NULL,
  "end_time" TIMESTAMPTZ(6) NOT NULL,
  "block_type" "resource_block_type" NOT NULL,
  "reason" VARCHAR(255) NOT NULL,
  "created_by_user_id" UUID,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "resource_blocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "resource_blocks_dealership_id_fkey"
    FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "resource_blocks_service_bay_id_fkey"
    FOREIGN KEY ("service_bay_id") REFERENCES "service_bays"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "resource_blocks_technician_id_fkey"
    FOREIGN KEY ("technician_id") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "resource_blocks_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "fk_resource_block_bay_dealership"
    FOREIGN KEY ("service_bay_id", "dealership_id") REFERENCES "service_bays"("id", "dealership_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "fk_resource_block_tech_dealership"
    FOREIGN KEY ("technician_id", "dealership_id") REFERENCES "technicians"("id", "dealership_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chk_resource_block_single_target"
    CHECK (
      ("service_bay_id" IS NOT NULL AND "technician_id" IS NULL)
      OR ("service_bay_id" IS NULL AND "technician_id" IS NOT NULL)
    ),
  CONSTRAINT "chk_resource_block_valid_window" CHECK ("end_time" > "start_time")
);

CREATE INDEX "resource_blocks_dealership_id_start_time_idx"
  ON "resource_blocks"("dealership_id", "start_time");

-- =============================================================================
-- Group C: Conversational AI Persistence (2 Tables for F5)
-- =============================================================================

-- 13. chat_sessions
CREATE TABLE "chat_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "bedrock_session_id" VARCHAR(64) NOT NULL,
  "bedrock_memory_id" VARCHAR(64),
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "turn_count" INTEGER NOT NULL DEFAULT 0,
  "rolling_state" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "pending_proposal" JSONB,
  "last_message_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_sessions_bedrock_session_id_key" UNIQUE ("bedrock_session_id"),
  CONSTRAINT "chat_sessions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chk_chat_session_status" CHECK ("status" IN ('ACTIVE', 'CLOSED')),
  CONSTRAINT "chk_chat_session_turn_count" CHECK ("turn_count" >= 0)
);

CREATE INDEX "chat_sessions_user_id_status_idx" ON "chat_sessions"("user_id", "status");

-- 14. chat_messages
CREATE TABLE "chat_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "session_id" UUID NOT NULL,
  "turn_number" INTEGER NOT NULL,
  "role" VARCHAR(20) NOT NULL,
  "content" TEXT NOT NULL,
  "citations" JSONB,
  "grounding_card" JSONB,
  "tool_traces" JSONB,
  "telemetry" JSONB,
  "appointment_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_messages_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chat_messages_appointment_id_fkey"
    FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "chk_chat_message_role" CHECK ("role" IN ('USER', 'ASSISTANT', 'SYSTEM_BLOCK'))
);

CREATE INDEX "chat_messages_session_id_turn_number_created_at_idx"
  ON "chat_messages"("session_id", "turn_number", "created_at");
