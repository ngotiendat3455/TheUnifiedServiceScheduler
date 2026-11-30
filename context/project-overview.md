# Project Overview — The Unified Service Scheduler

## 1. Big Picture (Tổng quan Dự án & Bài toán Nghiệp vụ)

### 1.1. Bối cảnh & Mục tiêu
* **Tên dự án:** Hệ thống Đặt lịch Xưởng dịch vụ Hợp nhất (*The Unified Service Scheduler*).
* **Lĩnh vực (Domain):** **Automotive Ownership (Hậu mãi & Bảo dưỡng sửa chữa)** theo mô hình **B2B2C SaaS**:
  * **Khách hàng mua phần mềm (B2B):** Các đại lý ô tô (*Dealerships*) và chuỗi xưởng dịch vụ muốn tối ưu công suất cầu nâng và năng suất giờ công kỹ thuật viên.
  * **Người dùng trực tiếp (End-Users):** Chủ xe (*Vehicle Owner*), Lễ tân / Cố vấn dịch vụ (*Service Advisor*), và Quản lý xưởng (*Workshop Controller*).
* **Nỗi đau cần giải quyết:** Thay thế quy trình xếp lịch thủ công (Excel, bảng trắng, sổ giấy) vốn thường xuyên gây ra 2 sự cố nghiêm trọng:
  1. **Overbooking (Nhận quá tải):** Nhận nhiều xe cùng giờ hơn số khoang sửa chữa vật lý hiện có.
  2. **Skill Mismatch (Lệch chuyên môn):** Nhận xe cần kỹ thuật đặc thù (ví dụ: xe Hybrid/EV điện cao áp) vào khung giờ không có kỹ thuật viên đủ chứng chỉ làm việc.

### 1.2. Ý tưởng Sản phẩm (Hybrid Traditional + Conversational AI)
Hệ thống kết hợp **cốt lõi giao dịch truyền thống chính xác tuyệt đối (ACID)** với **trải nghiệm hội thoại AI tự nhiên**:
* **Đa kênh đặt lịch cho Chủ xe:**
  * **Kênh Web truyền thống:** Chọn Đại lý $\rightarrow$ Xe $\rightarrow$ Dịch vụ $\rightarrow$ Khung giờ trống theo thời gian thực.
  * **Kênh Chat AI (AWS Bedrock + RAG):** Khách hàng mô tả nhu cầu bằng ngôn ngữ đời thường (*"Xe CR-V đi 4 vạn km, sáng thứ 7 tuần sau Quận 7 còn chỗ không?"*). AI tư vấn đúng hạng mục bảo dưỡng từ sổ tay kỹ thuật (RAG), kiểm tra lịch trống thực tế và chốt lịch khi khách xác nhận.
* **Tự động hóa vận hành & Quản trị ngoại lệ cho Xưởng:**
  * Hệ thống chạy **Background Job cuốn chiếu (Rolling Horizon 60 ngày)** tự động sinh sẵn lịch hoạt động của Khoang và ca trực của Kỹ thuật viên theo cấu hình cửa hàng & lịch nghỉ lễ.
  * **Lễ tân** gọi xác nhận trước giờ hẹn **1 tiếng** để phát hiện sớm khách hủy lịch và giải phóng tài nguyên ngay cho khách vãng lai (*Walk-in*).
  * **Quản lý xưởng** không cần nhập lịch thủ công mỗi sáng mà chỉ xử lý ngoại lệ (ví dụ: thợ báo nghỉ ốm đột xuất $\rightarrow$ đánh dấu nghỉ và tự động điều phối lại `Re-assign` sang thợ khác cùng chuyên môn).

### 1.3. Chân dung Người dùng (Personas) & Giá trị mang lại

| Persona | Mục tiêu chính | Thành phần hệ thống phục vụ trực tiếp |
| :--- | :--- | :--- |
| **1. Chủ xe (`Vehicle Owner`)** | Biết xe cần làm gói dịch vụ gì, đặt lịch trước nhiều ngày nhanh chóng, đến xưởng có sẵn khoang & thợ phục vụ ngay. | • Giao diện chọn giờ truyền thống (`GET /availability`, `POST /appointments`)<br>• Cửa sổ Chat AI (`POST /chat/booking` tích hợp AWS Bedrock) |
| **2. Lễ tân / Cố vấn (`Service Advisor`)** | Đặt lịch hộ khách gọi điện/vãng lai; gọi nhắc khách trước 1 giờ để thu hồi khoang trống nếu khách hủy kèo (*No-show*). | • Dashboard lịch hẹn trong ngày (`GET /dashboard/daily`)<br>• API xác nhận khách đến (`verify-arrival`) & hủy giải phóng chỗ (`cancel`) |
| **3. Quản lý xưởng (`Workshop Controller`)** | Cấu hình giờ mở cửa, nghỉ lễ, số khoang; điều phối lại nhân sự nhanh chóng khi có thợ nghỉ ốm hoặc khoang bảo trì đột xuất. | • Job cuốn chiếu sinh lịch 60 ngày (`Table 1` & `Table 2`)<br>• API báo nghỉ ốm (`PATCH roster`) & tự động đổi thợ (`POST reassign`) |

### 1.4. Bảy Điều kiện Bất biến Bắt buộc (*7 Non-Negotiable Invariants*)
Mọi luồng xử lý (dù từ Web, AI Chat hay Quản lý Re-assign) đều bắt buộc thỏa mãn 7 bất biến từ [requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L141-L157):
1. **No ServiceBay Double-Booking:** 1 Khoang chỉ phục vụ tối đa 1 lịch hẹn hiệu lực (`CONFIRMED` / `IN_PROGRESS`) tại mọi thời điểm.
2. **No Technician Double-Booking:** 1 Kỹ thuật viên chỉ làm tối đa 1 lịch hẹn hiệu lực tại mọi thời điểm.
3. **Full Duration Continuity:** Khoang và Kỹ thuật viên phải rảnh **liên tục** trọn vẹn trong khoảng `[start_time, start_time + duration)` và nằm trong giờ mở cửa / ca trực.
4. **Qualification Match:** Kỹ thuật viên bắt buộc sở hữu kỹ năng (`Skill`) mà `ServiceType` yêu cầu.
5. **4-Way Relational Integrity:** Bản ghi `Appointment` phải gắn kết hợp lệ đồng thời 4 thực thể: `Customer` + `Vehicle` (của khách đó) + `ServiceBay` (của đại lý đó) + `Technician` (của đại lý đó).
6. **Concurrency Atomicity:** Khi có $N$ yêu cầu đặt cùng lúc vào tài nguyên cuối cùng, chỉ đúng **1** giao dịch thành công (`201 Created`) và $N-1$ giao dịch nhận `409 Conflict`.
7. **Resource Release on Cancellation:** Khi lịch chuyển sang `CANCELLED`, Khoang và Kỹ thuật viên lập tức khả dụng trở lại cho lịch đặt mới.

---

## 2. Định hướng Phạm vi & Chiến lược Triển khai

Theo [requirement.md (Mục 4B)](file:///d:/AssignmentKeyloop/requirement.md#L107-L128), dự án chọn **Hướng 1: Tập trung Backend (Backend-Focused)** kết hợp một lớp **Thin Showcase Frontend**:

* **Trọng tâm Kỹ thuật (90% công sức — `NestJS + PostgreSQL`):**
  * Thiết kế Schema chuẩn hóa, ràng buộc toàn vẹn vật lý và cơ chế chống Race Condition.
  * Xây dựng bộ RESTful APIs hoàn chỉnh kèm tài liệu hợp đồng **OpenAPI / Swagger (`openapi.yaml`)**.
  * Tích hợp module hội thoại AI qua **AWS Bedrock** (có cơ chế Adapter/Mock để chạy kiểm thử độc lập không phụ thuộc tài khoản AWS khi chấm bài).
  * Bộ kiểm thử tự động toàn diện: Unit Tests, Integration Tests và **Concurrency Stress Tests** (bắn đồng thời hàng chục request tranh chấp 1 slot cuối).
* **Lớp Giao diện Trình diễn (10% công sức — `Next.js` Thin UI):**
  * Không sa đà vào các tính năng phụ trợ rườm rà (như quản trị user/role phức tạp, trang landing page cầu kỳ).
  * Tập trung vào **1 màn hình Demo trực quan** phục vụ Video thuyết trình 5–10 phút: bên trái là **Khung Chat AI & Form đặt nhanh**, bên phải là **Timeline Khoang & Kỹ thuật viên theo thời gian thực** để thấy rõ khoảnh khắc lịch hẹn được khóa (`CONFIRMED`), hủy (`CANCELLED`), hoặc đổi thợ (`Re-assign`).

---

## 3. System Design (Thiết kế Kiến trúc Hệ thống)

### 3.1. Công nghệ Lựa chọn (Proposed Tech Stack)

| Tầng | Công nghệ | Lý do lựa chọn (Technical Justifications) |
| :--- | :--- | :--- |
| **Backend Core** | **NestJS (TypeScript)** | Kiến trúc Modular & Dependency Injection rõ ràng; tích hợp sẵn `@nestjs/swagger` xuất chuẩn `openapi.yaml`, `@nestjs/schedule` cho Rolling Background Job, dễ tách Adapter để viết Unit/Integration Test. |
| **Database** | **PostgreSQL 16+** (`btree_gist`) | Hỗ trợ ACID Transaction mạnh mẽ, khóa dòng `SELECT ... FOR UPDATE`, kiểu khoảng thời gian `tstzrange` và ràng buộc loại trừ `EXCLUDE USING gist` chặn tuyệt đối lỗi đặt trùng giờ ở tầng vật lý. |
| **AI & RAG** | **AWS Bedrock** (`Bedrock Agent` với *Return of Control* hoặc `Converse API`) | Cung cấp khả năng hiểu ngôn ngữ tự nhiên, tra cứu sổ tay bảo dưỡng (Knowledge Base / RAG) và điều phối gọi công cụ (Tool Use) mà vẫn ủy quyền thực thi giao dịch về cho NestJS. |
| **Thin Demo UI** | **Next.js (App Router + Tailwind CSS)** | Đồng nhất ngôn ngữ TypeScript với NestJS, dựng nhanh giao diện Chat + Live Workshop Board trực quan cho buổi demo. |
| **Observability** | **Pino (`nestjs-pino`) + OpenTelemetry / Metrics** | Ghi nhận Structured JSON Logs kèm `correlation_id`, đo lường latency tìm slot, tỷ lệ `409 Conflict` khi tranh chấp và trace các bước suy luận của AI. |

### 3.2. Sơ đồ Kiến trúc Tổng quan

```mermaid
flowchart TB
    subgraph ClientLayer["Client Layer (Next.js Thin Demo UI / Swagger / cURL)"]
        WebBooking["Luồng Đặt lịch Chọn giờ"]
        ChatWidget["Cửa sổ Chat AI Đặt lịch"]
        StaffBoard["Bảng Điều phối Lễ tân & Quản lý"]
    end

    subgraph BackendLayer["NestJS Backend Application (Deterministic Core)"]
        API["REST Controllers + Validation Pipes + OpenAPI"]
        ChatOrch["Chat Orchestrator Module (IChatOrchestrator Port)"]
        AvailSvc["Availability Engine (Continuous Interval & Skill Matcher)"]
        BookSvc["Booking & Re-assign Service (ACID Transaction + Ordered Lock)"]
        RosterJob["Rolling Roster Scheduler (@nestjs/schedule - 60 Days Horizon)"]
    end

    subgraph CloudAILayer["AWS Cloud (Managed AI Layer - Pluggable)"]
        BedrockAgent["AWS Bedrock Agent (Return of Control Mode)"]
        BedrockKB["Bedrock Knowledge Base (RAG: Sổ tay Bảo dưỡng & Triệu chứng xe)"]
    end

    subgraph DataLayer["PostgreSQL 16 Database"]
        MasterTbl["Master Tables: Dealership, Customer, Vehicle, ServiceType, Skill, Bay, Tech"]
        Table1["Table 1: bay_daily_schedules (Lịch mở Khoang & Nghỉ lễ theo ngày)"]
        Table2["Table 2: technician_daily_rosters (Ca trực Thợ & Nghỉ ốm theo ngày)"]
        Table3["Table 3: appointments (Confirmed Records + GiST Overlap Constraint)"]
    end

    WebBooking --> API
    StaffBoard --> API
    ChatWidget --> API

    API --> AvailSvc
    API --> BookSvc
    API --> ChatOrch

    ChatOrch -- "1. Gửi câu chat + sessionId" --> BedrockAgent
    BedrockAgent <--> BedrockKB
    BedrockAgent -- "2. Return of Control (Yêu cầu checkAvailability / createAppointment)" --> ChatOrch
    ChatOrch -- "3. Thực thi nội bộ an toàn" --> AvailSvc
    ChatOrch -- "3. Thực thi Transaction" --> BookSvc

    RosterJob -. "Sinh cuốn chiếu 60 ngày" .-> Table1
    RosterJob -. "Sinh cuốn chiếu 60 ngày" .-> Table2

    AvailSvc --> MasterTbl
    AvailSvc --> Table1
    AvailSvc --> Table2
    AvailSvc --> Table3

    BookSvc --> Table1
    BookSvc --> Table2
    BookSvc --> Table3
```

---

## 4. Thiết kế Dữ liệu & Cơ chế Chống Đặt Trùng (Core Data & Concurrency)

### 4.1. Mô hình 3 Bảng Vận hành Trung tâm
Để vừa hỗ trợ đặt lịch trước nhiều tuần, vừa phục vụ bảng Dashboard và xử lý sự cố nhân sự hằng ngày mà không tạo rác dữ liệu:
1. **Table 1 — `bay_daily_schedules` (Lịch Khoang trên Dashboard):**
   * Lưu `1 dòng / Khoang / Ngày` gồm khung giờ hoạt động `[open_time, close_time)` và trạng thái (`OPEN`, `MAINTENANCE`, `CLOSED_HOLIDAY`).
2. **Table 2 — `technician_daily_rosters` (Lịch trực Kỹ thuật viên & Ngoại lệ):**
   * Lưu `1 dòng / Kỹ thuật viên / Ngày` gồm ca trực `[shift_start, shift_end)` và trạng thái (`SCHEDULED`, `ON_DUTY`, `SICK_LEAVE`, `OFF`).
3. **Table 3 — `appointments` (Bản ghi Lịch hẹn Xác nhận):**
   * Chỉ tạo dòng khi giao dịch đặt lịch thành công, gắn chặt 4 khóa ngoại `NOT NULL` (`customer_id`, `vehicle_id`, `service_bay_id`, `technician_id`).
   * Tách bạch **2 cột trạng thái**:
     * `status` (`CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`): Khóa tài nguyên ngay khi đặt thành công.
     * `arrival_confirmation_status` (`UNVERIFIED`, `VERIFIED`): Phục vụ Lễ tân gọi xác nhận trước 1 giờ.

### 4.2. Luồng Khóa Đồng thời 2 Lớp (Defense-in-Depth Concurrency Control)
Khi xử lý `POST /appointments` (dù gọi từ Web hay từ Bedrock Agent qua Return of Control):
1. **Bước 1 — Bắt đầu PostgreSQL Transaction:** Xác định `end_time = start_time + service_type.duration_minutes`.
2. **Bước 2 — Lọc & Khóa dòng theo ngày (`Granular Row-Level Lock`):**
   * Tìm Khoang khả dụng trên `Table 1` của ngày đặt và khóa bằng `SELECT ... FOR UPDATE` (sắp xếp theo `id` tăng dần để triệt tiêu nguy cơ Deadlock).
   * Tìm Kỹ thuật viên khả dụng trên `Table 2` của ngày đặt có đủ `required_skill`, ưu tiên theo chiến lược **`Skill Conservation`** (ít chứng chỉ hiếm hơn đứng trước) $\rightarrow$ **`Least-Loaded`** (ít phút bận trong ngày hơn đứng trước), rồi khóa dòng bằng `SELECT ... FOR UPDATE`.
3. **Bước 3 — Kiểm tra giao thoa liên tục & Ghi `Appointment`:**
   * Đảm bảo không có bản ghi `appointments` nào đang `CONFIRMED` / `IN_PROGRESS` giao thoa với `[start_time, end_time)`.
   * Thực thi `INSERT INTO appointments`.
4. **Bước 4 — Chốt chặn vật lý cuối cùng tại PostgreSQL (`GiST Exclusion Constraint`):**
   * Ngay cả khi có bất kỳ sai sót nào ở tầng ứng dụng, PostgreSQL vẫn đảm bảo bất biến #1, #2, #6 nhờ 2 ràng buộc vật lý:
     * `EXCLUDE USING gist (service_bay_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&) WHERE (status IN ('CONFIRMED', 'IN_PROGRESS'))`
     * `EXCLUDE USING gist (technician_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&) WHERE (status IN ('CONFIRMED', 'IN_PROGRESS'))`
   * Nếu vi phạm (SQLState `23P01` hoặc hết ứng viên sau khi lock), NestJS rollback và trả mã chuẩn **`409 Conflict`**.

---

## 5. Kiến trúc Kết hợp NestJS với AWS Bedrock Agent

### Cách kết nối chuẩn: Chế độ `Return of Control (ROC)`
Điểm mấu chốt khi kết hợp **AWS Bedrock Agent** (chạy trên AWS Cloud) với **NestJS + PostgreSQL** (chạy trong Docker/Local hoặc Private VPC):
* **Không dùng AWS Lambda gọi ngược về Backend** (vì Lambda trên AWS không thể gọi vào `localhost` khi chạy local hoặc khi giám khảo chấm bài).
* **Sử dụng tính năng `Return of Control` của Bedrock Agent:**
  1. NestJS gọi `InvokeAgentCommand` gửi lời nhắn của khách lên AWS Bedrock Agent.
  2. Bedrock Agent tự tra cứu **Knowledge Base (RAG)** để tư vấn gói dịch vụ phù hợp và phân tích tham số cần thiết.
  3. Khi cần kiểm tra lịch trống (`checkAvailability`) hoặc đặt lịch (`createAppointment`), Bedrock Agent **trả quyền điều khiển (`returnControl`) kèm bộ tham số JSON về thẳng cho NestJS**.
  4. NestJS gọi trực tiếp `AvailabilityService` / `BookingService` ngay trên PostgreSQL cục bộ, sau đó gửi kết quả trả lại cho Bedrock Agent trong cùng phiên để Agent viết câu phản hồi tự nhiên cho người dùng.
* **Cơ chế Fallback thân thiện khi chấm bài (`IChatOrchestrator`):**
  * Khi có cấu hình biến môi trường AWS (`BEDROCK_AGENT_ID`, `AWS_REGION`), hệ thống chạy `BedrockAgentOrchestrator` thật.
  * Khi chạy môi trường CI / Local Test không có khóa AWS, hệ thống tự động dùng `DeterministicMockOrchestrator` để mọi bài test tự động luôn chạy độc lập 100%.

---

## 6. Chiến lược Giám sát (Observability) & Giả định Nghiệp vụ (Assumptions)

### 6.1. Observability
* **Structured Logging:** Log định dạng JSON (`Pino`) gắn `requestId` / `correlationId` xuyên suốt từ HTTP Request $\rightarrow$ Bedrock Agent Session $\rightarrow$ Database Transaction.
* **Key Metrics:**
  * `booking_attempts_total` (phân loại theo `channel: web | ai_chat`, `result: confirmed | conflict_no_bay | conflict_no_tech`).
  * `booking_transaction_duration_ms` (đo thời gian giữ lock trong PostgreSQL).
  * `bedrock_invocation_latency_ms` (theo dõi độ trễ tầng AI độc lập với tầng Core).
* **Tracing:** Ghi lại chuỗi sự kiện `Return of Control` của Bedrock Agent để hiển thị minh bạch quá trình AI tra cứu RAG $\rightarrow$ gọi kiểm tra slot $\rightarrow$ chốt lịch.

### 6.2. Các Giả định Nghiệp vụ Chính thức (Assumptions)
1. **Cửa sổ đặt lịch:** Khách đặt trước tối thiểu `2 giờ` và tối đa `30 ngày`; Rolling Job luôn duy trì lịch Khoang & Thợ trước `60 ngày`.
2. **Quy ước nửa khoảng thời gian `[start_time, end_time)`:** Lịch hẹn `09:00–11:00` kết thúc đúng `11:00`, cho phép lịch tiếp theo bắt đầu ngay lúc `11:00` trên cùng Khoang/Thợ.
3. **Xác nhận vận hành trước 1 giờ:** Trạng thái `CONFIRMED` có hiệu lực giữ chỗ ngay khi đặt; Lễ tân dùng `arrival_confirmation_status` để kiểm tra trước 1 giờ và chuyển sang `CANCELLED` nếu khách báo hủy nhằm giải phóng chỗ tức thì.
4. **Điều phối ngoại lệ (`Re-assign`):** Chỉ chuyển giao lịch hẹn của thợ nghỉ đột xuất sang thợ khác cùng đại lý, đang trong ca trực và có đủ chứng chỉ yêu cầu mà không tự ý đổi giờ hẹn của khách.
5. **Chuẩn hóa Múi giờ:** Lưu trữ toàn bộ mốc thời gian ở dạng `TIMESTAMPTZ` (UTC) và quy đổi theo múi giờ cấu hình tại từng `Dealership`.
