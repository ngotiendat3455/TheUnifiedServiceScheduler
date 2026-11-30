# Work Breakdown Structure (WBS) & Thảo Luận Chi Tiết Từng Phân Hệ

Tài liệu này phân tích, phản biện kỹ thuật và chuẩn hóa 7 hạng mục công việc (WBS) dựa trên ý tưởng của bạn, đối chiếu chặt chẽ với [requirement.md](file:///d:/AssignmentKeyloop/requirement.md) và [analysis.md](file:///d:/AssignmentKeyloop/analysis.md) nhằm đảm bảo **tối đa điểm số kỹ thuật Backend** mà **không bị sa lầy vào các tính năng phụ tốn thời gian**.

---

## Bảng Tóm Tắt Đánh Giá Nhanh 7 Ý Tưởng Của Bạn

| # | Hạng mục bạn đề xuất | Đánh giá mức độ phù hợp | Đề xuất tinh chỉnh quan trọng |
| :-: | :--- | :--- | :--- |
| **1** | **DB Schema & State Machine** (`User`, `Store`, `Employment`, `Skill`, `Service`?) | **Rất chuẩn (Trọng tâm số 1)** | • Bắt buộc có đủ **`Vehicle`**, **`ServiceBay`** và **`ServiceType` rõ ràng** (để có `duration_minutes` & `required_skill`).<br>• Bỏ bảng `employment_type` phức tạp $\rightarrow$ dùng Enum `Role` gọn nhẹ. |
| **2** | **Auth Login / Register** (`JWT` chuyển thành `Cookie` ở NestJS) | **Hợp lý nhưng cần giới hạn Scope** | • Dùng **Dual-Extractor (`HttpOnly Cookie` cho Web + `Bearer JWT` cho Swagger/cURL)**.<br>• Làm gọn + có nút **1-Click Demo Login** cho 3 Persona, không sa đà làm quên mật khẩu/OTP. |
| **3** | **Queue cho Chatbot + Job đồng bộ hằng tháng + Gửi Email khi chốt** | **Đúng một nửa — Cần chỉnh lại Queue cho Chat!** | • **KHÔNG đẩy Chat vào Queue** (vì gọi Bedrock là `async I/O` không hề block main thread Node.js; đẩy vào Queue làm UI phải chờ/poll rất phức tạp).<br>• **NÊN dùng Async Event / Queue nhẹ cho Gửi Email** sau khi DB commit.<br>• Job đồng bộ chạy **cuốn chiếu mỗi đêm (luôn phủ 60 ngày)** thay vì 1 tháng/lần. |
| **4** | **Các màn hình Master Data** | **Cảnh báo quá tải (Scope Creep)** | • Đề bài chấm **Hướng 1 (Backend)** và yêu cầu **Seed Data**.<br>• Thay vì làm 5–6 màn hình CRUD thêm/sửa/xóa danh mục, hãy nạp qua **Seed Script** và chỉ làm thao tác **Đổi trạng thái Khoang / Báo ốm Thợ** ngay trên Dashboard. |
| **5** | **Màn hình Dashboard (Lễ tân & Quản lý)** | **Rất đáng làm cho Video Demo** | • Gom gọn trên **1 màn hình Timeline trực quan**: xem hàng Khoang (`Table 1`), hàng Thợ (`Table 2`), lịch hẹn (`Table 3`), nút xác nhận trước 1h và nút `Re-assign`. |
| **6** | **Màn hình Chatbot Khách hàng (+ Trang giới thiệu?)** | **Cần Chatbot/Đặt lịch, BỎ trang giới thiệu** | • **Không cần Landing Page quảng cáo** (giám khảo không chấm).<br>• Làm thẳng **Cổng Đặt Lịch Hợp Nhất** có 2 chế độ: *Chat với AI* và *Chọn giờ truyền thống*. |
| **7** | **Kiểm thử tự động, Cài đặt < 15p & Write-up** | **Bắt buộc & Quyết định điểm số** | • Mở rộng "Write-up 1 trang" thành đủ **System Design Doc** (Kiến trúc, Data Flow, Observability, Assumptions) + **`openapi.yaml`** + **`AI Collaboration Narrative`** + **Video 5–10 phút**. |

---

## Phân Tích & Thảo Luận Sâu Từng Hạng Mục

### 1. Thiết kế Cơ sở dữ liệu & State Machine (Database Schema)

#### A. Các thực thể bắt buộc phải có (Đối chiếu 7 Invariants)
Ngoài `users`, `dealerships` (*store*) và nhân sự mà bạn nêu, đề bài ([Invariant #5](file:///d:/AssignmentKeyloop/requirement.md#L153)) yêu cầu liên kết chặt 4 đối tượng trong bảng `appointments`, nên Schema cần chốt gồm **3 nhóm bảng**:

1. **Nhóm Master Data:**
   * `users`: Tài khoản đăng nhập (`id`, `email`, `password_hash`, `full_name`, `phone`, `role`: `'CUSTOMER' | 'SERVICE_ADVISOR' | 'WORKSHOP_MANAGER'`).
   * `vehicles`: Xe của khách hàng (`id`, `customer_id` FK $\rightarrow$ `users`, `vin`, `license_plate`, `make`, `model`, `year`). *(Bắt buộc theo đề bài)*.
   * `dealerships` (*Store*): Cửa hàng/Xưởng (`id`, `name`, `address`, `timezone`, `default_open_time`, `default_close_time`).
   * `dealership_holidays`: Ngày nghỉ lễ của cửa hàng (`id`, `dealership_id`, `holiday_date`, `reason`).
   * `service_bays`: Khoang sửa chữa vật lý thuộc cửa hàng (`id`, `dealership_id`, `bay_code`, `name`, `is_active`). *(Bắt buộc theo đề bài)*.
   * `technicians`: Hồ sơ kỹ thuật viên thuộc cửa hàng (`id`, `dealership_id`, `employee_code`, `full_name`, `skills` hoặc bảng nối `technician_skills`, `default_shift_start`, `default_shift_end`).
   * `service_types`: Danh mục gói dịch vụ (`id`, `code`, `name`, `description`, `duration_minutes`, `required_skill`, `symptom_keywords` cho RAG).

2. **Nhóm Vận hành & Lịch hẹn (3 Bảng Lõi):**
   * **Table 1 — `bay_daily_schedules`:** Lịch mở khoang từng ngày (`dealership_id`, `service_bay_id`, `work_date`, `open_time`, `close_time`, `bay_status`: `'OPEN' | 'MAINTENANCE' | 'CLOSED_HOLIDAY'`).
   * **Table 2 — `technician_daily_rosters`:** Lịch trực thợ từng ngày (`dealership_id`, `technician_id`, `work_date`, `shift_start`, `shift_end`, `attendance_status`: `'SCHEDULED' | 'ON_DUTY' | 'SICK_LEAVE' | 'OFF'`).
   * **Table 3 — `appointments`:** Bản ghi lịch hẹn (`customer_id`, `vehicle_id`, `dealership_id`, `service_bay_id`, `technician_id`, `service_type_id`, `start_time`, `end_time`, `status`, `arrival_confirmation_status`, `booking_channel`).

#### B. Trả lời 2 câu hỏi thảo luận của bạn ở Bước 1:
* **Câu hỏi 1: `employment_type` và `skill` nên tách bảng hay gộp thẳng vào nhân viên?**
  * **Về `employment_type`:** Không cần tạo bảng riêng. Lễ tân và Quản lý nằm ở `users.role`, còn người trực tiếp cầm cờ-lê sửa xe nằm ở bảng `technicians` (đúng tên thực thể trong `requirement.md`).
  * **Về `skill`:** Có 2 lựa chọn đều tốt:
    * *Cách gọn nhất (Đúng gợi ý đề bài dòng 111):* Dùng cột mảng **`skills TEXT[]`** ngay trong bảng `technicians` (ví dụ `['GENERAL_MAINTENANCE', 'EV_HIGH_VOLTAGE']`) kết hợp Enum kiểm tra hợp lệ ở code NestJS. Truy vấn kiểm tra kỹ năng bằng `service.required_skill = ANY(tech.skills)` và đếm số kỹ năng bằng `cardinality(tech.skills)` cực kỳ ngắn gọn, không cần `JOIN` thêm 2 bảng phụ!
* **Câu hỏi 2: Có cần định nghĩa rõ ràng cửa hàng cung cấp những dịch vụ gì (`ServiceType`) không?**
  * **BẮT BUỘC PHẢI CÓ!** Vì nếu khách đặt lịch mà không gắn vào 1 `ServiceType` cụ thể, hệ thống sẽ mù tịt 2 thông số sống còn:
    1. **Mất bao lâu (`duration_minutes`)?** Không biết mất 60 phút hay 120 phút thì không thể tính `end_time` để kiểm tra khoang & thợ có rảnh liên tục hay không (**Invariant #3**).
    2. **Cần thợ bằng cấp gì (`required_skill`)?** Không biết yêu cầu chứng chỉ gì thì không chặn được lỗi gán nhầm thợ (**Invariant #4**).
  * *Mẹo xử lý thực tế khi khách "không biết xe bị bệnh gì":* Ta tạo sẵn trong `service_types` một gói tên là **`Kiểm tra & Chẩn đoán tổng quát (General Diagnostics)` — thời lượng `45 phút` — yêu cầu kỹ năng `DIAGNOSTICS`**. Nếu khách chat với AI kiểu *"Xe anh tự nhiên nổi đèn vàng, chẳng biết hỏng gì"*, AI sẽ gợi ý đặt gói Chẩn đoán 45 phút này! Vừa thực tế 100%, vừa giữ nguyên kỷ luật dữ liệu.

#### C. Sơ đồ State Machine của Lịch hẹn (`Appointment`)

```mermaid
stateDiagram-v2
    [*] --> CONFIRMED : Đặt thành công (Khóa Khoang + Thợ ngay lập tức)
    CONFIRMED --> IN_PROGRESS : Khách mang xe tới xưởng nhận ca
    CONFIRMED --> CANCELLED : Khách tự hủy / Lễ tân gọi trước 1h báo hủy (Nhả tài nguyên ngay)
    IN_PROGRESS --> COMPLETED : Hoàn tất bàn giao xe
    CANCELLED --> [*]
    COMPLETED --> [*]
```
*(Song song đó, cờ vận hành của Lễ tân chạy độc lập trên lịch `CONFIRMED`: `UNVERIFIED` $\rightarrow$ `VERIFIED` trước giờ hẹn 1 tiếng).*

---

### 2. Phân hệ Xác thực (`JWT` từ NestJS chuyển thành `HttpOnly Cookie`)

* **Tính khả thi:** **Làm rất tốt và chuẩn bảo mật!**
  * Khi đăng nhập qua `POST /api/v1/auth/login`, NestJS tạo `JWT` và gắn vào `res.cookie('access_token', token, { httpOnly: true, sameSite: 'lax', path: '/' })`. Next.js gọi API tự động đính kèm cookie mà JavaScript độc hại (XSS) không đọc trộm được.
* **Mẹo kỹ thuật rất quan trọng (Dual Token Extractor):**
  * Trong `JwtStrategy` của NestJS, viết hàm lấy token từ **cả 2 nơi**: **(1) Đọc từ Cookie `access_token`** VÀ **(2) Nếu không có cookie thì đọc từ Header `Authorization: Bearer <token>`**.
  * *Tại sao nên làm vậy?* Để trên trình duyệt Next.js thì chạy bằng Cookie siêu mượt, còn khi giám khảo mở **Swagger UI** hoặc chạy bộ script **cURL** test API thì chỉ cần truyền `Bearer Token` là chạy ngon lành mà không phải lo quản lý file cookie phức tạp!
* **Giới hạn phạm vi:** Chỉ làm Login / Register đơn giản + Seed sẵn 3 tài khoản mẫu (Chủ xe Minh, Lễ tân Lan, Quản lý Hùng) kèm thanh **"Chuyển nhanh vai trò Demo (1-click Switch Persona)"** trên giao diện.

---

### 3. Hàng đợi (Queue), Đồng bộ Lịch & Gửi Email khi chốt

Đây là chỗ cần phân biệt rất rõ bản chất bất đồng bộ của Node.js/NestJS để kiến trúc không bị cồng kềnh oan:

1. **Chatbot KHÔNG NÊN đẩy vào Background Queue:**
   * Trong NestJS (Node.js), lệnh `await bedrockClient.send(...)` là **Non-blocking Network I/O**. Trong 1–2 giây chờ AWS Bedrock trả lời, Event Loop của NestJS hoàn toàn rảnh để xử lý hàng trăm request đặt lịch khác, **tuyệt đối không làm đơ (block) main thread**!
   * Nếu đưa Chat vào Queue (như BullMQ), khách gửi câu hỏi xong không nhận được câu trả lời ngay mà Frontend phải ngồi hỏi đi hỏi lại (*polling*) hoặc dựng WebSocket phức tạp không cần thiết. Gọi trực tiếp `async/await` (hoặc HTTP Stream) ở API `/chat/booking` vừa gọn vừa nhanh nhất.
2. **Gửi Email xác nhận khi khách chốt lịch $\rightarrow$ RẤT NÊN chạy Bất đồng bộ (Async Event / Queue):**
   * Khi khách bấm chốt lịch, Database Transaction khóa Khoang & Thợ rồi lưu `CONFIRMED` chỉ mất `~15ms`. Nếu bắt API phải đợi gửi xong Email qua SMTP (mất 1–3 giây, hoặc mạng chập chờn) mới trả kết quả thì rất tệ.
   * **Giải pháp đẹp & nhẹ nhất:** Sau khi Transaction commit thành công, NestJS phát sự kiện bất đồng bộ `@OnEvent('appointment.confirmed', { async: true })` (hoặc đẩy vào hàng đợi nhẹ như **`pg-boss`** dùng luôn PostgreSQL sẵn có mà **không cần cài thêm container Redis**!). Worker ngầm sẽ gửi Email thông báo (khi chạy local Docker có thể gắn **Mailpit** — một hộp thư web giả lập cực nhẹ để lúc quay Video Demo bạn mở tab Mailpit lên thấy ngay bức thư xác nhận gửi cho khách kèm tên Kỹ thuật viên & Khoang sửa chữa!).
3. **Job đồng bộ lịch Khoang & Thợ:**
   * Thay vì chờ **mỗi tháng chạy 1 lần** (dễ bị hụt lịch đặt vào những ngày cuối tháng như ngày 28–30), dùng `@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)` chạy câu lệnh SQL `INSERT ... ON CONFLICT DO NOTHING` cực nhẹ (~20ms) để **luôn bù thêm ngày mới vào cửa sổ 60 ngày tới**.

---

### 4, 5 & 6. Quy hoạch Giao diện (Tránh làm thừa, tập trung đúng chỗ ăn điểm)

Vì chúng ta nộp bài theo **Hướng 1 — Backend Focused**, giao diện Next.js cần tinh gọn, sắc sảo, không dàn trải:

* **Hạng mục 4 (Master Data):**
  * **Không xây các trang CRUD** tạo sửa xóa Cửa hàng / Xe / Gói dịch vụ / Nhân viên (dùng `prisma/seed.ts` hoặc SQL Seed tạo sẵn bộ dữ liệu mẫu cực chuẩn).
  * Chỉ mở các API `GET` danh mục và tích hợp thao tác quản trị thực tế ngay trên Dashboard: **Đổi trạng thái Khoang (`OPEN` $\leftrightarrow$ `MAINTENANCE`)** và **Đổi trạng thái Thợ (`ON_DUTY` $\leftrightarrow$ `SICK_LEAVE`)**.
* **Hạng mục 5 (Màn hình Dashboard cho Lễ tân & Quản lý — `/dashboard`):**
  * Hiển thị bảng Timeline trong ngày của chi nhánh đang chọn:
    * Khu vực nhắc việc **Lễ tân**: Danh sách lịch hẹn sắp bắt đầu trong 60 phút (`UNVERIFIED`) kèm nút `Xác nhận khách tới` và nút `Hủy & Giải phóng khoang`.
    * Khu vực **Quản lý**: Danh sách Kỹ thuật viên trực ngày hôm đó kèm nút `Báo nghỉ ốm` $\rightarrow$ tự động kích hoạt `Re-assign` lịch hẹn sang thợ khác đủ chuyên môn.
* **Hạng mục 6 (Màn hình Đặt lịch & Chatbot cho Khách hàng — `/`):**
  * **Bỏ trang giới thiệu (Landing Page)** để giám khảo mở `http://localhost:3000` là trải nghiệm được tính năng cốt lõi ngay lập tức.
  * Màn hình chính tích hợp 2 tab đặt lịch cho Chủ xe: **Chat với AI Tư vấn & Đặt lịch (Bedrock)** và **Form Chọn Ngày Giờ Truyền Thống** (cùng gọi chung xuống 1 lõi Backend).

---

### 7. Kiểm thử Tự động, Tài liệu Cài đặt (< 15 phút) & Bộ Bàn Giao

Để khớp 100% tiêu chí chấm điểm ở [Mục 4 & 5 của requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L82-L157), gói bàn giao cuối cùng cần có đủ:

1. **Automated Test Suite (Trọng số điểm cao nhất):**
   * **Unit Tests:** Kiểm tra logic khớp kỹ năng, thuật toán ưu tiên giữ thợ chuyên gia (*Skill Conservation*), validate khung giờ làm việc/nghỉ lễ, và kiểm tra cổng an toàn AI (*Confirmation Gate*).
   * **Integration Tests (trên PostgreSQL thật):** Kiểm tra đủ 7 Invariants (đặt lệch kỹ năng bị chặn, rảnh nửa chừng bị chặn, hủy lịch nhả khoang ngay lập tức, Re-assign khi thợ ốm).
   * **Concurrency Stress Test:** Dùng `Promise.all` bắn đồng thời `20` request đặt lịch vào cùng 1 khung giờ khi xưởng chỉ còn đúng `1` khoang/thợ hợp lệ $\rightarrow$ Assert chính xác **`1` request nhận `201 Created`** và **`19` request nhận `409 Conflict`**, trong DB chỉ có đúng `1` bản ghi `CONFIRMED`.
2. **Cài đặt & Chạy thử < 15 phút (`Clean Machine Setup`):**
   * `docker compose up -d` dựng sẵn PostgreSQL 16 (+ Mailpit nếu demo email).
   * 1 lệnh duy nhất khởi tạo schema, nạp `btree_gist` constraint, chạy Rolling Job 60 ngày và nạp Seed Data.
   * Chạy mặc định ở `CHAT_PROVIDER_MODE=MOCK` (không bắt người chấm phải có tài khoản AWS), và chuyển sang AWS Bedrock thật ngay khi điền key vào `.env`.
3. **Bộ Tài liệu Bắt buộc (Không chỉ dừng ở 1 trang tóm tắt):**
   * `docs/system-design.md` (~3–4 trang súc tích, trình bày rõ: Architecture Diagram, Data Flow, Tech Justifications, Observability, Business Assumptions & GenAI Design Usage).
   * `openapi.yaml` (xuất tự động từ NestJS Swagger) + script test nhanh `scripts/demo-scenarios.sh` (hoặc `.ps1` / test harness).
   * `README.md` kèm hướng dẫn chạy nhanh và mục **AI Collaboration Narrative** (kể lại cụ thể cách điều phối AI qua `context/`, kiểm chứng và sửa các lỗi edge-case).

---

## Lộ Trình Triển Khai 6 Chặng Đã Chốt (Finalized Milestones)

Thứ tự triển khai được sắp xếp theo đúng dòng chảy phụ thuộc dữ liệu (**Hạ tầng dữ liệu & Auth $\rightarrow$ Lõi Tạo lịch hẹn $\rightarrow$ Lõi Vận hành xưởng $\rightarrow$ Trợ lý AI $\rightarrow$ Giao diện Đặt lịch rồi tới Dashboard**):

1. **`F1 — Service Scope, Database Schema & Seed Data` ([Spec](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md)):**
   * Chốt phạm vi 6 gói dịch vụ chuẩn & sổ tay `service_guidelines` (khớp sẵn cho RAG ở `F5`), PostgreSQL Schema 11 bảng, ràng buộc vật lý `btree_gist` + Composite FKs, Seed Data kịch bản thực tế và hàm sinh lịch cuốn chiếu 60 ngày cho `Table 1` & `Table 2`.
2. **`F2 — Auth Login / Register & Persona RBAC` ([Spec](file:///d:/AssignmentKeyloop/context/features/F2-auth-login-register.md)):**
   * Xác thực `JWT` lưu trong `HttpOnly Cookie` tại NestJS kết hợp `Dual-Token Extractor` (hỗ trợ cả `Bearer Token` cho Swagger/cURL), phân quyền theo vai trò + cô lập chi nhánh (`dealershipId`), và nút `1-Click Demo Persona Switch`.
3. **`F3 — Core Availability & Concurrency Booking Engine (+ Async Email)` ([Spec](file:///d:/AssignmentKeyloop/context/features/F3-core-availability-and-booking-engine.md)):**
   * **Trái tim của hệ thống:** API danh mục nền, `AvailabilityService` (quét khoảng trống liên tục cho cả Khoang & Thợ đủ chứng chỉ), `BookingService` (ACID Transaction + khóa dòng có thứ tự `SELECT ... FOR UPDATE` + thuật toán *Skill Conservation* + hủy lịch giải phóng chỗ tức thì), gửi Email bất đồng bộ sau commit (kèm `Mailpit`), và bộ **Concurrency Stress Test**.
4. **`F4 — Workshop Operations Backend & Rolling Scheduler`:**
   * Hoàn thiện các API vận hành cho Lễ tân & Quản lý trên nền `F3`: xem Timeline Dashboard ngày (`GET /dashboard/daily`), Lễ tân xác nhận khách đến trước 1 giờ (`verify-arrival`), Quản lý đổi trạng thái Khoang bảo trì / báo Thợ nghỉ ốm (`SICK_LEAVE`) & tự động điều phối lại (`Re-assign`), cùng `@Cron` chạy ngầm hằng đêm duy trì cửa sổ lịch 60 ngày.
5. **`F5 — Conversational AI Booking Backend (AWS Bedrock + RAG + Mock)`:**
   * Xây dựng `ChatOrchestratorPort` kết nối **AWS Bedrock Agent (`Return of Control`)** + tra cứu sổ tay `service_guidelines` (RAG) gọi thẳng vào `AvailabilityService` và `BookingService` của `F3`, kèm `MockChatOrchestrator` để chạy kiểm thử offline không cần AWS key.
6. **`F6 — Thin Next.js Showcase UI, Observability & Final Deliverables`:**
   * **F6.1 (UI Khách hàng — làm trước để tạo lịch hẹn thật):** Cổng Đặt Lịch Hợp Nhất gồm cửa sổ *Chat AI* và *Form Chọn Giờ Truyền Thống* (Tailwind CSS v4).
   * **F6.2 (UI Vận hành Xưởng — hiển thị trực quan lịch vừa tạo):** Màn hình *Workshop Timeline Dashboard* cho Lễ tân (xác nhận trước 1h / hủy nhả khoang) & Quản lý (báo thợ ốm / `Re-assign`).
   * **F6.3 (Đóng gói bàn giao):** Hoàn thiện `nestjs-pino` observability, xuất `openapi.yaml`, bộ script demo `cURL`, tài liệu `docs/system-design.md` và `README.md` (*AI Collaboration Narrative*).
