# Feature Spec F1: Phạm Vi Dịch Vụ, Database Schema & Seed Data

* **Feature ID:** `F1`
* **Trạng thái:** `DONE` (Đã triển khai & vượt qua 100% Integration Tests `AC1`–`AC6`)
* **Phụ thuộc:** [requirement.md](file:///d:/AssignmentKeyloop/requirement.md), [project-overview.md](file:///d:/AssignmentKeyloop/context/project-overview.md), [coding-standard.md](file:///d:/AssignmentKeyloop/context/coding-standard.md)
* **Mục tiêu cốt lõi:** Xác định dứt điểm **Phạm vi Dịch vụ Xưởng & Sổ tay RAG (`Service Scope & Guidelines`)** bằng Design Thinking để khi sang `F4 (AI Chatbot)` không bao giờ bị lệch dữ liệu hay phải sửa lại Database, sau đó chốt toàn bộ **PostgreSQL Schema, State Machine, Ràng buộc Bất biến vật lý và Seed Data**.

---

## Phần 1: Design Thinking — Xác Định Phạm Vi Dịch Vụ Để Không Ảnh Hưởng Tới Chatbot & RAG

Nỗi lo của bạn hoàn toàn chính xác: **Nếu ở `F1` ta tạo bảng `service_types` tùy tiện mà không tính trước khách hàng sẽ chat hỏi gì và RAG sẽ đọc tài liệu gì ở `F4`, hệ thống sẽ bị "đứt gãy ánh xạ"** (RAG khuyên một kiểu nhưng trong Database lại không có mã dịch vụ hoặc kỹ năng tương ứng để đặt lịch).

Áp dụng **5 bước Design Thinking** để khóa chặt phạm vi Dịch vụ & RAG ngay từ `F1`:

### 1. Empathize (Thấu cảm: Khách hàng thực tế sẽ nhắn gì vào Chatbot?)
Khi chủ xe mở cửa sổ Chat của đại lý ô tô, câu hỏi của họ luôn rơi vào **5 nhóm tình huống đời thực**:
1. **Hỏi theo số Km (Bảo dưỡng định kỳ):** *"Xe CR-V của anh đi được 40.000 km rồi thì cần làm gói nào, mất mấy tiếng?"* hoặc *"Xe mới chạy 1 vạn km đi thay dầu nhanh được không?"*
2. **Tả triệu chứng hỏng hóc cơ/điện thông thường:** *"Đạp phanh kêu két két"*, *"Bật điều hòa buổi trưa không mát, có mùi ẩm"*.
3. **Xe Điện / Hybrid cần kỹ thuật cao:** *"Xe điện của chị báo lỗi hệ thống pin cao áp / sạc chậm"* (Tình huống chuẩn của đề bài để kiểm tra chứng chỉ hiếm).
4. **Mơ hồ, không biết xe bị bệnh gì:** *"Xe tự nhiên sáng đèn cá vàng (Check Engine), nghe tiếng kêu lạ dưới gầm nhưng anh không biết hỏng gì"*.
5. **Hỏi dịch vụ NGOÀI phạm vi đặt lịch tự động theo giờ & Hỏi chính sách xưởng:**
   * Ví dụ: *"Xe anh bị đâm móp đầu, muốn làm đồng sơn toàn bộ xe"* hoặc *"Muốn độ pô, remaps công suất"* (Đồng sơn/đại tu mất 3–7 ngày và cần giám định bảo hiểm trực tiếp, không thể đặt tự động 1–2 tiếng trên cầu nâng bảo dưỡng).
   * Hoặc hỏi quy định: *"Đặt lịch xong đến trễ 30 phút có sao không? Hủy lịch trước bao lâu?"*

### 2. Define (Định nghĩa nguyên tắc kết nối giữa Database `F1` và Chatbot `F4`)
Để `F1` và `F4` khớp nhau 100% mà không bao giờ phải đập đi sửa lại Schema:
* **Nguyên tắc 1 — Danh mục đóng có lối thoát (`Bounded Catalog with Diagnostic Fallback`):** Xưởng chỉ cung cấp một tập hợp gói dịch vụ chuẩn xác định trước (`service_types`). Mọi triệu chứng chưa rõ ràng đều gom về gói **"Kiểm tra & Chẩn đoán tổng quát (45 phút)"**.
* **Nguyên tắc 2 — Neo cứng RAG vào Mã dịch vụ (`Grounded RAG Foreign Key`):** Mọi bài viết hướng dẫn trong kho kiến thức RAG (`service_guidelines`) đều phải lưu ngay trong Database từ `F1` và gắn khóa ngoại trực tiếp `recommended_service_type_id` trỏ tới `service_types.id` (hoặc gắn cờ `is_bookable_online = false` cho các ca đồng sơn/ngoài phạm vi để AI biết từ chối lịch sự).
* **Nguyên tắc 3 — Kiểm tra chéo Loại động cơ xe (`Vehicle Powertrain Guard`):** Bảng `vehicles` cần lưu rõ xe là `ICE` (Xăng/Dầu), `HYBRID`, hay `EV` (Thuần điện) để Chatbot/Backend không bao giờ tư vấn gói *"Thay dầu động cơ"* cho xe thuần điện hoặc gói *"Pin cao áp EV"* cho xe xăng truyền thống!

### 3. Ideate (Chốt Bộ 6 Gói Dịch Vụ Chuẩn + 5 Kỹ Năng + Phạm Vi RAG Guidelines)

#### A. Bộ 5 Mã Kỹ Năng Chuẩn (`SkillCode`)
1. `GENERAL_MAINTENANCE`: Bảo dưỡng định kỳ tiêu chuẩn (thay dầu, lọc, kiểm tra định kỳ).
2. `BRAKE_CHASSIS`: Chuyên môn hệ thống Phanh, Gầm, Hệ thống treo & Lái.
3. `AC_ELECTRICAL`: Chuyên môn Điện thân xe & Hệ thống Điều hòa không khí.
4. `DIAGNOSTICS`: Chuyên môn Chẩn đoán lỗi điện tử bằng máy chuyên hãng (OBD/Scan tool).
5. `EV_HIGH_VOLTAGE`: Chứng chỉ An toàn Điện cao áp cấp độ cao cho xe Hybrid / Thuần điện (EV) — *Kỹ năng hiếm tại xưởng*.

#### B. Bộ 6 Gói Dịch Vụ Chuẩn (`service_types`) — Đa dạng thời lượng & kỹ năng

| Mã chuẩn (`code`) | Tên gói dịch vụ | Thời lượng | Kỹ năng yêu cầu (`required_skill`) | Loại xe áp dụng | Mục đích phục vụ Chatbot & Test Invariants |
| :--- | :--- | :---: | :--- | :---: | :--- |
| `GENERAL_DIAGNOSTICS` | Kiểm tra & Chẩn đoán lỗi tổng quát | **45 phút** | `DIAGNOSTICS` | `ALL` | Đón toàn bộ ca khách tả triệu chứng mơ hồ / nổi đèn báo lỗi. Test thời lượng lẻ `45p`. |
| `MAINT_MINOR_10K` | Bảo dưỡng định kỳ cấp nhỏ (5k/10k/20k/30k km) | **60 phút** | `GENERAL_MAINTENANCE` | `ICE, HYBRID` | Ca phổ thông ngắn `60p`. Test thuật toán *Giữ thợ chuyên gia (Skill Conservation)*. |
| `BRAKE_SUSPENSION` | Kiểm tra & Bảo dưỡng Phanh – Gầm | **90 phút** | `BRAKE_CHASSIS` | `ALL` | Đón triệu chứng phanh kêu, mòn má phanh, rung lắc gầm. Test ca `90p`. |
| `AC_CLIMATE_SERVICE` | Bảo dưỡng & Sửa chữa Hệ thống Điều hòa | **90 phút** | `AC_ELECTRICAL` | `ALL` | Đón triệu chứng điều hòa nóng, có mùi, yếu gió. |
| `MAINT_MAJOR_40K` | Bảo dưỡng định kỳ cấp lớn (40k/80k km) | **120 phút** | `GENERAL_MAINTENANCE` | `ALL` | **Khớp nguyên văn ví dụ Happy Path của [requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L42)** (`120 phút`). Test ca dài 2 tiếng chống gán thợ chỉ rảnh nửa chừng! |
| `EV_HV_BATTERY_DIAG` | Kiểm tra & Bảo dưỡng Hệ thống Điện cao áp EV/Hybrid | **180 phút** | `EV_HIGH_VOLTAGE` | `HYBRID, EV` | **Khớp nguyên văn ví dụ Skill Mismatch của [requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L38)**. Test ca `3 tiếng`, tranh chấp thợ hiếm và báo động đỏ khi thợ EV nghỉ ốm! |

#### C. Bộ 3 Nhóm Tài Liệu `RAG Guidelines` (`service_guidelines`) lưu ngay trong DB
1. **Nhóm 1 — Hướng dẫn theo Cột mốc Bảo dưỡng (`MILEAGE_SCHEDULE`):** Quy định hãng cho mốc `5.000–30.000 km` ($\rightarrow$ trỏ về `MAINT_MINOR_10K`), mốc `40.000 / 80.000 km` ($\rightarrow$ trỏ về `MAINT_MAJOR_40K`), và bảo dưỡng định kỳ pin xe điện ($\rightarrow$ trỏ về `EV_HV_BATTERY_DIAG`).
2. **Nhóm 2 — Hướng dẫn Chẩn đoán Triệu chứng (`SYMPTOM_GUIDE`):** Ánh xạ mô tả tiếng người (phanh kêu/rung $\rightarrow$ `BRAKE_SUSPENSION`; điều hòa nóng/hôi $\rightarrow$ `AC_CLIMATE_SERVICE`; đèn Check Engine/tiếng gõ lạ $\rightarrow$ `GENERAL_DIAGNOSTICS`; lỗi sạc/cảnh báo pin cao áp $\rightarrow$ `EV_HV_BATTERY_DIAG`).
3. **Nhóm 3 — Quy tắc Vận hành & Hạng mục Ngoài phạm vi (`WORKSHOP_POLICY`):**
   * *Chính sách đặt & giữ chỗ:* Đặt trước từ `2 giờ` đến `30 ngày`; Lễ tân gọi xác nhận trước `60 phút`; khách nên có mặt trước `10 phút`; nếu tới trễ quá `20 phút` không báo trước xưởng có quyền dời lịch.
   * *Hạng mục không nhận đặt tự động online (`is_bookable_online = false`):* Đồng sơn gò hàn tai nạn nặng, đại tu máy hạ động cơ nhiều ngày, độ chế xe sai đăng kiểm $\rightarrow$ Hướng dẫn khách liên hệ trực tiếp Cố vấn dịch vụ hoặc đặt gói `GENERAL_DIAGNOSTICS` để đánh giá sơ bộ.

### 4. Prototype & 5. Test (Chuyển hóa thành Kiến trúc Dữ liệu Vật lý bên dưới)
Nhờ thiết kế trên, khi sang `F4`, dù dùng **AWS Bedrock Knowledge Base** (xuất bảng `service_guidelines` thành file Markdown đưa lên S3/KB) hay dùng **Return of Control Tool (`lookupGuidelines`)** truy vấn trực tiếp PostgreSQL, Chatbot đều trả về đúng `service_type.code` hợp lệ 100%!

---

## Phần 2: Technical Specification — PostgreSQL Schema & State Machine

### 2.1. Công nghệ & Extensions PostgreSQL
* **PostgreSQL Version:** `pgvector/pgvector:pg16` (qua Docker Compose — tích hợp sẵn cả `btree_gist` lẫn `vector` cho Hybrid RAG ở `F5`).
* **ORM & Migration:** **Prisma ORM** (quản lý schema TypeScript chặt chẽ) kết hợp **SQL Migration tùy chỉnh** cho các tính năng nâng cao của PostgreSQL:
  * `CREATE EXTENSION IF NOT EXISTS "pgcrypto";` (sinh UUID).
  * `CREATE EXTENSION IF NOT EXISTS "btree_gist";` (**Bắt buộc** để kết hợp so sánh bằng `=` trên UUID với toán tử giao thoa khoảng thời gian `&&` trên `tstzrange`).
  * `CREATE EXTENSION IF NOT EXISTS "vector";` (**Bắt buộc** cho cột `vector(1024)` và chỉ mục HNSW của bảng `rag_document_chunks` phục vụ Hybrid RAG ở `F5`).

### 2.2. Định nghĩa Enums

```sql
CREATE TYPE user_role AS ENUM ('CUSTOMER', 'SERVICE_ADVISOR', 'WORKSHOP_MANAGER');
CREATE TYPE powertrain_type AS ENUM ('ICE', 'HYBRID', 'EV');
CREATE TYPE skill_code AS ENUM (
  'GENERAL_MAINTENANCE',
  'BRAKE_CHASSIS',
  'AC_ELECTRICAL',
  'DIAGNOSTICS',
  'EV_HIGH_VOLTAGE'
);
CREATE TYPE guideline_category AS ENUM ('MILEAGE_SCHEDULE', 'SYMPTOM_GUIDE', 'WORKSHOP_POLICY');
CREATE TYPE bay_daily_status AS ENUM ('OPEN', 'MAINTENANCE', 'CLOSED_HOLIDAY');
CREATE TYPE roster_attendance_status AS ENUM ('SCHEDULED', 'ON_DUTY', 'SICK_LEAVE', 'OFF');
CREATE TYPE appointment_status AS ENUM (
  'CONFIRMED',
  'AWAITING_REASSIGNMENT',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);
CREATE TYPE resource_block_type AS ENUM ('MAINTENANCE', 'STAFF_UNAVAILABLE', 'BREAK');
CREATE TYPE arrival_confirmation_status AS ENUM ('UNVERIFIED', 'VERIFIED');
CREATE TYPE booking_channel AS ENUM ('WEB', 'AI_CHAT', 'WALK_IN');
```

### 2.3. Thiết kế Chi tiết 14 Bảng Dữ liệu (DDL Chuẩn Hóa)

#### Nhóm A: Tài khoản, Cửa hàng & Danh mục Nền (Master Data — 8 bảng)

1. **`dealerships` (Cửa hàng / Đại lý dịch vụ)**
   * `id` (`UUID` PK)
   * `code` (`VARCHAR(32)` UNIQUE NOT NULL — ví dụ: `'HCM_Q7'`, `'HCM_Q1'`)
   * `name` (`VARCHAR(150)` NOT NULL)
   * `address` (`TEXT` NOT NULL)
   * `timezone` (`VARCHAR(64)` NOT NULL DEFAULT `'Asia/Ho_Chi_Minh'`)
   * `default_open_time` (`TIME` NOT NULL DEFAULT `'08:00:00'`)
   * `default_close_time` (`TIME` NOT NULL DEFAULT `'17:00:00'`)
   * `slot_step_minutes` (`INT` NOT NULL DEFAULT `30`)
   * `is_active` (`BOOLEAN` NOT NULL DEFAULT `true`)
   * `created_at`, `updated_at` (`TIMESTAMPTZ`)

2. **`dealership_holidays` (Lịch nghỉ lễ của từng cửa hàng)**
   * `id` (`UUID` PK)
   * `dealership_id` (`UUID` NOT NULL FK $\rightarrow$ `dealerships.id` ON DELETE CASCADE)
   * `holiday_date` (`DATE` NOT NULL)
   * `name` (`VARCHAR(150)` NOT NULL)
   * `UNIQUE (dealership_id, holiday_date)`

3. **`users` (Chủ xe, Lễ tân, Quản lý xưởng)**
   * `id` (`UUID` PK)
   * `email` (`VARCHAR(255)` UNIQUE NOT NULL)
   * `password_hash` (`VARCHAR(255)` NOT NULL)
   * `full_name` (`VARCHAR(150)` NOT NULL)
   * `phone` (`VARCHAR(32)` NOT NULL)
   * `role` (`user_role` NOT NULL DEFAULT `'CUSTOMER'`)
   * `dealership_id` (`UUID` NULL FK $\rightarrow$ `dealerships.id` — `NULL` với `CUSTOMER`, `NOT NULL` với nhân sự xưởng)
   * `CHECK ((role = 'CUSTOMER' AND dealership_id IS NULL) OR (role <> 'CUSTOMER' AND dealership_id IS NOT NULL))`
   * `created_at`, `updated_at` (`TIMESTAMPTZ`)

4. **`vehicles` (Xe thuộc sở hữu của Chủ xe)**
   * `id` (`UUID` PK)
   * `customer_id` (`UUID` NOT NULL FK $\rightarrow$ `users.id`)
   * `vin` (`VARCHAR(17)` UNIQUE NOT NULL)
   * `license_plate` (`VARCHAR(20)` UNIQUE NOT NULL)
   * `make` (`VARCHAR(64)` NOT NULL — ví dụ `'Honda'`, `'VinFast'`)
   * `model` (`VARCHAR(64)` NOT NULL — ví dụ `'CR-V'`, `'VF8'`)
   * `year` (`INT` NOT NULL)
   * `powertrain` (`powertrain_type` NOT NULL DEFAULT `'ICE'`)
   * `current_mileage_km` (`INT` NOT NULL DEFAULT `0`)
   * **`UNIQUE (id, customer_id)`** *(Phục vụ Composite FK bảo vệ Invariant #5 ở bảng `appointments`!)*

5. **`service_bays` (Khoang sửa chữa / Cầu nâng thuộc Cửa hàng)**
   * `id` (`UUID` PK)
   * `dealership_id` (`UUID` NOT NULL FK $\rightarrow$ `dealerships.id`)
   * `bay_code` (`VARCHAR(32)` NOT NULL — ví dụ `'BAY_01'`)
   * `name` (`VARCHAR(100)` NOT NULL — ví dụ `'Khoang Cầu Nâng #1'`)
   * `is_active` (`BOOLEAN` NOT NULL DEFAULT `true`)
   * `UNIQUE (dealership_id, bay_code)`
   * **`UNIQUE (id, dealership_id)`** *(Phục vụ Composite FK bảo vệ Invariant #5!)*

6. **`technicians` (Kỹ thuật viên sửa chữa thuộc Cửa hàng)**
   * `id` (`UUID` PK)
   * `dealership_id` (`UUID` NOT NULL FK $\rightarrow$ `dealerships.id`)
   * `employee_code` (`VARCHAR(32)` NOT NULL — ví dụ `'TECH_Q7_01'`)
   * `full_name` (`VARCHAR(150)` NOT NULL)
   * `skills` (`skill_code[]` NOT NULL — có `GIN Index` để lọc kỹ năng nhanh)
   * `default_shift_start` (`TIME` NOT NULL DEFAULT `'08:00:00'`)
   * `default_shift_end` (`TIME` NOT NULL DEFAULT `'17:00:00'`)
   * `working_days_mask` (`INT[]` NOT NULL DEFAULT `'{1,2,3,4,5,6}'` — Thứ 2 đến Thứ 7 theo chuẩn ISO `1..7`)
   * `is_active` (`BOOLEAN` NOT NULL DEFAULT `true`)
   * `UNIQUE (dealership_id, employee_code)`
   * **`UNIQUE (id, dealership_id)`** *(Phục vụ Composite FK bảo vệ Invariant #5!)*
   * `CHECK (cardinality(skills) > 0)`

7. **`service_types` (Danh mục 6 Gói Dịch vụ Chuẩn)**
   * `id` (`UUID` PK)
   * `code` (`VARCHAR(64)` UNIQUE NOT NULL)
   * `name` (`VARCHAR(150)` NOT NULL)
   * `description` (`TEXT` NOT NULL)
   * `duration_minutes` (`INT` NOT NULL CHECK (`duration_minutes > 0 AND duration_minutes <= 480`))
   * `required_skill` (`skill_code` NOT NULL)
   * `compatible_powertrains` (`powertrain_type[]` NOT NULL DEFAULT `'{ICE,HYBRID,EV}'`)
   * `estimated_price_vnd` (`BIGINT` NOT NULL DEFAULT `0`)
   * `is_active` (`BOOLEAN` NOT NULL DEFAULT `true`)

8. **`service_guidelines` & `rag_document_chunks` (Sổ tay `Service Guides` & Vector Chunks cho Hybrid RAG ở `F5`)**
   * Bảng gốc `service_guidelines`:
     * `id` (`UUID` PK), `guide_id` (`VARCHAR(20)` UNIQUE — `'SG-01'..'SG-10'`), `slug` (`VARCHAR(100)` UNIQUE), `title` (`VARCHAR(200)`), `category` (`guideline_category`), `content_markdown` (`TEXT`), `compatible_powertrains` (`powertrain_type[]`), `is_bookable_online` (`BOOLEAN`), `recommended_service_type_id` (`UUID` NULL FK $\rightarrow$ `service_types.id`).
     * `CHECK ((is_bookable_online = true AND recommended_service_type_id IS NOT NULL) OR (is_bookable_online = false OR category = 'WORKSHOP_POLICY'))`
   * Bảng đoạn nhúng `rag_document_chunks` (Phục vụ tìm kiếm Vector `Titan Embeddings v2` + BM25 Full-Text ở `F5`):
     * `id` (`UUID` PK), `guideline_id` (`UUID` NOT NULL FK $\rightarrow$ `service_guidelines.id` ON DELETE CASCADE), `chunk_index` (`INT` NOT NULL), `section_heading` (`VARCHAR(200)` NOT NULL), `chunk_text` (`TEXT` NOT NULL), `metadata` (`JSONB` NOT NULL), `embedding` (`vector(1024)` NULL — có chỉ mục `HNSW (embedding vector_cosine_ops)`), `search_vector` (`tsvector` GENERATED — có chỉ mục `GIN`).

---

#### Nhóm B: Bốn Bảng Vận Hành & Giao Dịch Lõi (Operational & Transactional Core — 4 bảng)

9. **Table 1 — `bay_daily_schedules` (Khung mở cửa chuẩn của Khoang theo ngày)**
   * `id` (`UUID` PK)
   * `dealership_id` (`UUID` NOT NULL)
   * `service_bay_id` (`UUID` NOT NULL)
   * `work_date` (`DATE` NOT NULL)
   * `open_time` (`TIMESTAMPTZ` NOT NULL)
   * `close_time` (`TIMESTAMPTZ` NOT NULL)
   * `bay_status` (`bay_daily_status` NOT NULL DEFAULT `'OPEN'`)
   * `notes` (`VARCHAR(255)` NULL)
   * `UNIQUE (service_bay_id, work_date)`
   * `FOREIGN KEY (service_bay_id, dealership_id) REFERENCES service_bays (id, dealership_id) ON DELETE CASCADE`
   * `CHECK (close_time > open_time)`

10. **Table 2 — `technician_daily_rosters` (Ca trực chuẩn của Kỹ thuật viên theo ngày)**
    * `id` (`UUID` PK)
    * `dealership_id` (`UUID` NOT NULL)
    * `technician_id` (`UUID` NOT NULL)
    * `work_date` (`DATE` NOT NULL)
    * `shift_start` (`TIMESTAMPTZ` NOT NULL)
    * `shift_end` (`TIMESTAMPTZ` NOT NULL)
    * `attendance_status` (`roster_attendance_status` NOT NULL DEFAULT `'SCHEDULED'`)
    * `absence_reason` (`VARCHAR(255)` NULL)
    * `UNIQUE (technician_id, work_date)`
    * `FOREIGN KEY (technician_id, dealership_id) REFERENCES technicians (id, dealership_id) ON DELETE CASCADE`
    * `CHECK (shift_end > shift_start)`

11. **Table 3 — `appointments` (Bản ghi Lịch hẹn Xác nhận — Chốt chặn 7 Invariants)**
    * `id` (`UUID` PK)
    * `booking_reference` (`VARCHAR(20)` UNIQUE NOT NULL — ví dụ `'KLP-20261205-A1B2'`)
    * `dealership_id` (`UUID` NOT NULL FK $\rightarrow$ `dealerships.id`)
    * `customer_id` (`UUID` NOT NULL FK $\rightarrow$ `users.id`)
    * `vehicle_id` (`UUID` NOT NULL)
    * `service_bay_id` (`UUID` NOT NULL)
    * `technician_id` (`UUID` NOT NULL)
    * `service_type_id` (`UUID` NOT NULL FK $\rightarrow$ `service_types.id`)
    * `start_time` (`TIMESTAMPTZ` NOT NULL)
    * `end_time` (`TIMESTAMPTZ` NOT NULL)
    * `status` (`appointment_status` NOT NULL DEFAULT `'CONFIRMED'`)
    * `reassignment_reason` (`VARCHAR(255)` NULL — ghi lý do khi chuyển sang `'AWAITING_REASSIGNMENT'`, xóa về `NULL` khi trở lại `'CONFIRMED'`)
    * `arrival_confirmation_status` (`arrival_confirmation_status` NOT NULL DEFAULT `'UNVERIFIED'`)
    * `booking_channel` (`booking_channel` NOT NULL DEFAULT `'WEB'`)
    * `customer_notes` (`TEXT` NULL)
    * `cancelled_reason` (`VARCHAR(255)` NULL)
    * `cancelled_at` (`TIMESTAMPTZ` NULL)
    * `verified_at` (`TIMESTAMPTZ` NULL)
    * `created_at`, `updated_at` (`TIMESTAMPTZ`)

12. **Table 4 — `resource_blocks` (Khóa khoảng thời gian bận / bảo trì theo giờ — `Block Time`)**
    * *Mục đích:* Cho phép Lễ tân / Quản lý khóa linh hoạt một khoảng thời gian `[start_time, end_time)` trong ngày cho **1 Khoang** (bảo trì cầu nâng 2 tiếng) hoặc **1 Kỹ thuật viên** (xin ra ngoài / họp chuyên môn 2 tiếng) thay vì phải đóng chết cả ngày, mà vẫn giữ bảng `appointments` tuân thủ 100% Invariant #5 (4 khóa ngoại `NOT NULL`).
    * `id` (`UUID` PK)
    * `dealership_id` (`UUID` NOT NULL FK $\rightarrow$ `dealerships.id`)
    * `service_bay_id` (`UUID` NULL)
    * `technician_id` (`UUID` NULL)
    * `start_time` (`TIMESTAMPTZ` NOT NULL)
    * `end_time` (`TIMESTAMPTZ` NOT NULL)
    * `block_type` (`resource_block_type` NOT NULL — `'MAINTENANCE' | 'STAFF_UNAVAILABLE' | 'BREAK'`)
    * `reason` (`VARCHAR(255)` NOT NULL)
    * `created_by_user_id` (`UUID` NULL FK $\rightarrow$ `users.id`)
    * `is_active` (`BOOLEAN` NOT NULL DEFAULT `true`)
    * `created_at`, `updated_at` (`TIMESTAMPTZ`)
    * `CHECK ((service_bay_id IS NOT NULL AND technician_id IS NULL) OR (service_bay_id IS NULL AND technician_id IS NOT NULL))`
    * `FOREIGN KEY (service_bay_id, dealership_id) REFERENCES service_bays (id, dealership_id) ON DELETE CASCADE`
    * `FOREIGN KEY (technician_id, dealership_id) REFERENCES technicians (id, dealership_id) ON DELETE CASCADE`
    * `CHECK (end_time > start_time)`

#### Nhóm C: Hai Bảng Lưu Trữ Phiên Hội Thoại & Lịch Sử Tin Nhắn AI (`F5` Persistence — 2 bảng)

13. **`chat_sessions` (Quản lý Phiên Chat, Ngữ cảnh Tích lũy & `Confirmation Gate`)**
    * `id` (`UUID` PK)
    * `user_id` (`UUID` NOT NULL FK $\rightarrow$ `users.id` ON DELETE CASCADE)
    * `bedrock_session_id` (`VARCHAR(64)` UNIQUE NOT NULL — truyền vào `InvokeAgentCommand.sessionId` cho ngữ cảnh ngắn hạn `15 phút`)
    * `bedrock_memory_id` (`VARCHAR(64)` NULL — tùy chọn khi bật `ENABLE_BEDROCK_AGENT_MEMORY=true`; mặc định `NULL` vì hệ thống tiêm trực tiếp ngữ cảnh dài hạn từ PostgreSQL với chi phí \$0)
    * `status` (`VARCHAR(20)` NOT NULL DEFAULT `'ACTIVE'` — `'ACTIVE' | 'CLOSED'`)
    * `turn_count` (`INT` NOT NULL DEFAULT `0`)
    * `rolling_state` (`JSONB` NOT NULL DEFAULT `'{}'` — lưu `vehicleId`, `dealershipCode`, `serviceCode`, `targetDate` tích lũy qua các lượt chat)
    * `pending_proposal` (`JSONB` NULL — lưu `{ proposalTurn, dealershipCode, vehicleId, serviceCode, startTimeIso }` để kiểm tra cứng `Confirmation Gate`)
    * `last_message_at` (`TIMESTAMPTZ` NOT NULL DEFAULT `NOW()`)
    * `created_at`, `updated_at` (`TIMESTAMPTZ`)

14. **`chat_messages` (Lưu toàn bộ Tin nhắn, Trích dẫn RAG & Telemetry Prompt Cache)**
    * `id` (`UUID` PK)
    * `session_id` (`UUID` NOT NULL FK $\rightarrow$ `chat_sessions.id` ON DELETE CASCADE)
    * `turn_number` (`INT` NOT NULL)
    * `role` (`VARCHAR(20)` NOT NULL — `'USER' | 'ASSISTANT' | 'SYSTEM_BLOCK'`)
    * `content` (`TEXT` NOT NULL)
    * `citations` (`JSONB` NULL — danh sách mã `Service Guides` đã trích dẫn, ví dụ `["SG-02"]`)
    * `grounding_card` (`JSONB` NULL — dữ liệu thẻ gợi ý / chờ xác nhận để UI render lại khi khách bấm F5 reload trang)
    * `tool_traces` (`JSONB` NULL — nhật ký các bước gọi tool `Return of Control`)
    * `telemetry` (`JSONB` NULL — lưu `cacheWriteInputTokens`, `cacheReadInputTokens`, `latencyMs`, `guardrailAction`)
    * `appointment_id` (`UUID` NULL FK $\rightarrow$ `appointments.id` — gắn liên kết nếu lượt chat đó chốt thành công lịch hẹn)
    * `created_at` (`TIMESTAMPTZ` NOT NULL DEFAULT `NOW()`)

#### Ràng buộc Toàn vẹn Vật lý Đặc biệt trên bảng `appointments` (Điểm nhấn Kiến trúc Senior):

```sql
-- 1. Bảo vệ vật lý Invariant #5 (4-Way Relational Integrity):
-- Đảm bảo Vehicle bắt buộc thuộc về đúng Customer đó:
ALTER TABLE appointments
  ADD CONSTRAINT fk_appointment_vehicle_owner
  FOREIGN KEY (vehicle_id, customer_id)
  REFERENCES vehicles (id, customer_id);

-- Đảm bảo ServiceBay bắt buộc thuộc về đúng Dealership đó:
ALTER TABLE appointments
  ADD CONSTRAINT fk_appointment_bay_dealership
  FOREIGN KEY (service_bay_id, dealership_id)
  REFERENCES service_bays (id, dealership_id);

-- Đảm bảo Technician bắt buộc thuộc về đúng Dealership đó:
ALTER TABLE appointments
  ADD CONSTRAINT fk_appointment_tech_dealership
  FOREIGN KEY (technician_id, dealership_id)
  REFERENCES technicians (id, dealership_id);

-- 2. Bảo vệ vật lý Invariant #1, #6, #7 (Cấm tuyệt đối đặt trùng Khoang khi lịch đang hiệu lực hoặc đang chờ điều phối lại):
ALTER TABLE appointments
  ADD CONSTRAINT excl_no_bay_double_booking
  EXCLUDE USING gist (
    service_bay_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  )
  WHERE (status IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS'));

-- 3. Bảo vệ vật lý Invariant #2, #6, #7 (Cấm tuyệt đối đặt trùng Kỹ thuật viên khi lịch đang hiệu lực hoặc đang chờ điều phối lại):
ALTER TABLE appointments
  ADD CONSTRAINT excl_no_tech_double_booking
  EXCLUDE USING gist (
    technician_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  )
  WHERE (status IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS'));

-- 4. Kiểm tra tính hợp lệ thời gian cơ bản:
ALTER TABLE appointments
  ADD CONSTRAINT chk_appointment_valid_window
  CHECK (end_time > start_time);
```

---

## Phần 3: State Machines & Quy Tắc Chuyển Trạng Thái

### 3.1. Trạng thái Lịch hẹn (`appointments.status`)
* `[*] -> CONFIRMED`: Tạo mới khi thỏa mãn đồng thời đủ 3 trụ cột (**Khoang rảnh + Kỹ thuật viên đủ kỹ năng rảnh + Không trùng lịch/Block Time**). Nếu lúc đặt mới mà thiếu điều kiện thì trả ngay `409 Conflict`, tuyệt đối không tạo bản ghi treo.
* `CONFIRMED -> AWAITING_REASSIGNMENT`: Xảy ra khi lịch đã chốt trước đó nhưng sau này gặp sự cố vận hành (Kỹ thuật viên nghỉ ốm/`is_active = false`, hoặc Quản lý tạo `Block Time` bảo trì Khoang / bận đột xuất đè vào khung giờ hẹn). Trong trạng thái này, tài nguyên lành lặn còn lại vẫn tiếp tục được giữ khóa để không bị khách khác lấy mất trong lúc chờ Manager điều phối.
* `AWAITING_REASSIGNMENT -> CONFIRMED`: Khi Manager gán thủ công Kỹ thuật viên/Khoang thay thế hợp lệ (hoặc Lễ tân `Reschedule` sang khung giờ mới hợp lệ) và hệ thống kiểm tra đạt lại đủ 3 trụ cột. *(Nếu không tìm được người đủ kỹ năng hoặc bấm gán sai bằng cấp, giao dịch bị từ chối và lịch giữ nguyên ở `AWAITING_REASSIGNMENT`)*.
* `CONFIRMED -> IN_PROGRESS`: Xe vào khoang bắt đầu làm dịch vụ *(chỉ cho phép từ `CONFIRMED`; cấm chuyển từ `AWAITING_REASSIGNMENT` khi chưa có đủ Khoang & Thợ hợp lệ)*.
* `CONFIRMED | AWAITING_REASSIGNMENT -> CANCELLED`: Khách tự hủy, Lễ tân gọi trước 1 giờ khách báo hủy, hoặc hủy do không dời được lịch $\rightarrow$ **Tự động thoát khỏi điều kiện `WHERE`, giải phóng tức thì Khoang & Thợ (Invariant #7)**.
* `IN_PROGRESS -> COMPLETED`: Bàn giao xe hoàn tất.
* **Cấm chuyển ngược:** `CANCELLED` hoặc `COMPLETED` là trạng thái kết thúc (terminal states).

### 3.2. Trạng thái Xác nhận Trước 1 Giờ (`appointments.arrival_confirmation_status`)
* Chỉ áp dụng khi `status = 'CONFIRMED'`:
  * Mặc định lúc mới đặt: `UNVERIFIED`.
  * Lễ tân gọi xác nhận khách sẽ tới: chuyển sang `VERIFIED` (lưu `verified_at = NOW()`).

### 3.3. Trạng thái Ca trực Kỹ thuật viên (`technician_daily_rosters.attendance_status`)
* `SCHEDULED` (Job cuốn chiếu 60 ngày tạo mặc định) $\rightarrow$ `ON_DUTY` (đang trực) hoặc `SICK_LEAVE` / `OFF` (khi Manager báo nghỉ đột xuất).
* Chỉ kỹ thuật viên có trạng thái `IN ('SCHEDULED', 'ON_DUTY')` mới được phép nhận lịch hẹn mới hoặc nhận ca `Re-assign`.

---

## Phần 4: Kịch Bản Seed Data & Rolling Roster Job (60 Ngày)

Bộ `seed` của `F1` được thiết kế có chủ đích để vừa chạy Demo mượt mà, vừa có sẵn dữ liệu test mọi kịch bản khó:

1. **2 Chi nhánh Đại lý (`dealerships`):**
   * **Chi nhánh Quận 7 (`HCM_Q7` — Chi nhánh chính để Demo):** Mở cửa `08:00 – 17:00` (`Asia/Ho_Chi_Minh`), gồm **3 Khoang** (`Bay #1`, `Bay #2`, `Bay #3`) và **4 Kỹ thuật viên** có phân tầng kỹ năng rõ rệt:
     * *Trần Văn Bình:* `['GENERAL_MAINTENANCE']` *(Thợ bảo dưỡng cơ bản — dùng để chứng minh hệ thống ưu tiên gán anh Bình trước cho ca thường để giữ thợ giỏi!)*.
     * *Lê Hoàng Nam:* `['GENERAL_MAINTENANCE', 'BRAKE_CHASSIS', 'AC_ELECTRICAL']` *(Thợ đa năng cơ-điện lạnh)*.
     * *Phạm Quốc Khánh:* `['DIAGNOSTICS', 'BRAKE_CHASSIS']` *(Thợ chẩn đoán & gầm phanh)*.
     * *Nguyễn Minh Tuấn:* `['GENERAL_MAINTENANCE', 'DIAGNOSTICS', 'EV_HIGH_VOLTAGE']` *(Kỹ thuật viên **duy nhất** tại Q7 có bằng Điện cao áp EV — dùng để demo kịch bản hết thợ EV hoặc anh Tuấn báo nghỉ ốm!)*.
   * **Chi nhánh Quận 1 (`HCM_Q1`):** Gồm **2 Khoang** và **2 Kỹ thuật viên** (dùng để kiểm thử chống gán nhầm Khoang/Thợ của Quận 1 sang lịch hẹn Quận 7 — **Invariant #5**).
2. **Tài khoản mẫu cho 3 Personas (`users`) & Xe (`vehicles`):**
   * `minh.nguyen@example.com` (*Chủ xe — Anh Minh*): Sở hữu **Honda CR-V 2024** (`VIN: 1HGCM82633A004352`, động cơ `ICE`, ODO `39.800 km`) và **VinFast VF8 2025** (`VIN: RLVVF8AA000123456`, động cơ `EV`, ODO `15.000 km`).
   * `lan.le@keyloop-demo.vn` (*Lễ tân — Chị Lan*, thuộc `HCM_Q7`).
   * `hung.tran@keyloop-demo.vn` (*Quản lý xưởng — Anh Hùng*, thuộc `HCM_Q7`).
3. **6 Gói dịch vụ (`service_types`) + 10 Bài hướng dẫn Sổ tay (`service_guidelines`):**
   * Phủ đủ 6 gói ở Phần 1 + 10 bài hướng dẫn chi tiết (mốc 10k, 40k, phanh kêu, điều hòa nóng, lỗi pin EV, đèn Check Engine, chính sách hủy/trễ hẹn, và từ chối đồng sơn/độ xe online) tại thư mục `docs/service-guides/` và băm sẵn vào `rag_document_chunks` để phục vụ Hybrid RAG ở `F5`.
4. **Hàm Khởi tạo Cuốn chiếu 60 Ngày (`RosterGenerator`):**
   * Chạy ngay trong bước Seed (và dùng lại cho Cronjob hằng đêm): sinh dòng cho **60 ngày tiếp theo** vào `bay_daily_schedules` (Table 1) và `technician_daily_rosters` (Table 2), tự động đánh dấu `CLOSED_HOLIDAY` cho các ngày nằm trong `dealership_holidays` và `OFF` cho ngày Chủ nhật của thợ.

---

## Phần 5: Tiêu Chí Nghiệm Thu Chặng F1 (Acceptance Criteria & Automated Tests)

Chặng `F1` chỉ được đánh dấu hoàn thành (`DONE`) khi vượt qua toàn bộ các bài kiểm tra thực tế sau trên PostgreSQL container:

- [x] **AC1 — Single-Command Database Setup:** Chạy `docker compose up -d` và `npm run db:setup` (migrate + seed) hoàn tất sạch sẽ dưới 30 giây, tạo đầy đủ 15 bảng vật lý (gồm cả `resource_blocks`, `rag_document_chunks`, `chat_sessions`, `chat_messages`), dữ liệu mẫu và lịch cuốn chiếu 60 ngày.
- [x] **AC2 — DB-Level Double-Booking Rejection (Invariants #1 & #2):** Integration test thử `INSERT` trực tiếp 2 dòng `appointments` (`CONFIRMED`) giao thoa thời gian (`09:00–11:00` và `10:00–12:00`) trên cùng `service_bay_id` hoặc cùng `technician_id` $\rightarrow$ PostgreSQL bắt buộc ném lỗi `23P01 (exclusion_violation)`.
- [x] **AC3 — Adjacent Half-Open Interval Allowed:** `INSERT` ca 1 lúc `09:00–11:00` và ca 2 lúc `11:00–13:00` trên cùng Khoang & Thợ $\rightarrow$ Thành công 100% nhờ quy ước `[)`.
- [x] **AC4 — Cancelled Slot Re-bookable Immediately (Invariant #7):** Khi ca `09:00–11:00` đổi `status = 'CANCELLED'`, `INSERT` một ca mới trùng đúng `09:00–11:00` trên cùng Khoang & Thợ đó $\rightarrow$ Thành công ngay lập tức.
- [x] **AC5 — Cross-Dealership & Wrong-Owner Rejection (Invariant #5):** Integration test thử tạo `Appointment` tại Quận 7 nhưng truyền `service_bay_id` của Quận 1 (hoặc `vehicle_id` không thuộc `customer_id`) $\rightarrow$ PostgreSQL chặn ngay bằng lỗi Foreign Key `23503`.
- [x] **AC6 — Idempotent Rolling Roster Generation:** Gọi hàm sinh lịch 60 ngày 2 lần liên tiếp không gây lỗi trùng khóa và không ghi đè các dòng đã được Manager đánh dấu `SICK_LEAVE` hoặc `MAINTENANCE`.
