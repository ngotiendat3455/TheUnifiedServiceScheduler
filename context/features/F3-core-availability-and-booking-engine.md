# Feature Spec F3: Core Availability & Concurrency Booking Engine (+ Async Email)

* **Feature ID:** `F3`
* **Trạng thái:** `DONE` (Đã triển khai & vượt qua 100% Unit, Integration & 20-Way Concurrency Tests `AC1`–`AC8`)
* **Phụ thuộc:** [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md), [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/context/features/F2-auth-login-register.md), [requirement.md](file:///d:/AssignmentKeyloop/requirement.md)
* **Mục tiêu cốt lõi:** Xây dựng "trái tim" đặt lịch của toàn hệ thống — đảm bảo **100% cả 3 Core Requirements và 7 Điều kiện Bất biến (Invariants)** của đề bài thông qua thuật toán tìm khoảng trống liên tục, giao dịch khóa đồng thời chống Deadlock (`ACID + Ordered SELECT FOR UPDATE + GiST`), giải phóng tài nguyên tức thì khi hủy, và gửi Email thông báo bất đồng bộ sau khi giao dịch thành công.

---

## Phần 1: Design Thinking — Trái Tim Của Mọi Luồng Đặt Lịch

### 1. Empathize (Ai phụ thuộc vào Engine này?)
* **Chủ xe (Web & AI Chatbot):** Cần biết chính xác khung giờ nào **thực sự đặt được** trong ngày mong muốn (không báo ảo những giờ có Khoang nhưng thiếu Thợ đúng bằng cấp, hoặc giờ gần lúc đóng cửa không kịp làm xong xe). Khi bấm chốt phải nhận kết quả ngay dưới `50ms`, sau đó nhận được Email xác nhận rõ ràng.
* **Lễ tân (`Service Advisor`):** Đặt lịch hộ khách gọi điện hoặc khách vãng lai đứng ngay tại quầy (`WALK_IN`), và khi bấm Hủy lịch thì giây tiếp theo Khoang & Thợ phải mở lại ngay cho xe khác vào.
* **Hệ thống dưới tải cao (`Race Condition`):** Khi 20 khách hàng cùng bấm đặt vào đúng cầu nâng hoặc ông thợ EV duy nhất lúc `09:00`, hệ thống tuyệt đối không được gán trùng, không được treo Deadlock, chỉ cho đúng `1` người thành công và báo `409 Conflict` sạch sẽ cho `19` người còn lại.

### 2. Define (Bài toán cốt lõi cần giải quyết ở F3)
1. **Tìm kiếm khả dụng liên tục (`Continuous Dual-Resource Availability`):** Một mốc `start_time` chỉ hợp lệ khi tồn tại **ít nhất 1 Khoang (`OPEN`)** VÀ **ít nhất 1 Kỹ thuật viên (`SCHEDULED`/`ON_DUTY`, có `required_skill`)** rảnh **xuyên suốt** từ `start_time` đến `start_time + duration_minutes`.
2. **Cấp phát thông minh & Khóa nguyên tử (`Smart Allocation & Atomic Locking`):** Chọn cặp `(ServiceBay, Technician)` tối ưu (ưu tiên giữ thợ chuyên gia bậc cao cho việc khó — *Skill Conservation*) bên trong một Transaction an toàn tuyệt đối trước truy cập đồng thời.
3. **Tách rời Gửi Email khỏi Giao dịch chính (`Post-Commit Async Side Effect`):** Không để độ trễ mạng hay lỗi SMTP làm chậm hoặc làm rollback lịch hẹn đã chốt trong PostgreSQL.

---

## Phần 2: Thuật Toán Lõi & Kiến Trúc Xử Lý Đồng Thời

### 2.1. Thuật Toán 1: Kiểm Tra Khung Giờ Khả Dụng (`AvailabilityService`)

Với yêu cầu tra cứu cho `dealershipId`, `serviceTypeId` và ngày địa phương `date` (`YYYY-MM-DD` tính theo `dealership.timezone`):

1. **Bước 1 — Kiểm tra quy tắc đầu vào & Cửa sổ thời gian:**
   * Nếu truyền kèm `vehicleId`, kiểm tra `vehicle.powertrain` có nằm trong `serviceType.compatible_powertrains` hay không (chặn đặt nhầm gói xe xăng cho xe điện và ngược lại).
   * Kiểm tra `date` không nằm ở quá khứ và không vượt quá giới hạn đặt trước `MAX_BOOKING_HORIZON_DAYS` (`30 ngày`).
2. **Bước 2 — Tải dữ liệu ngày trong 4 câu truy vấn có Index (chỉ quét đúng 1 ngày của 1 đại lý):**
   * **Tập Khoang mở (`openBays`):** Các dòng trong `bay_daily_schedules` (`Table 1`) có `work_date = date`, `bay_status = 'OPEN'` và `service_bays.is_active = true`. *(Nếu rỗng $\rightarrow$ trả ngay `slots: []`, lý do nghỉ lễ hoặc không có khoang mở).*
   * **Tập Thợ đủ chuẩn đang trực (`qualifiedTechs`):** Các dòng trong `technician_daily_rosters` (`Table 2`) có `work_date = date`, `attendance_status IN ('SCHEDULED', 'ON_DUTY')`, `technicians.is_active = true` VÀ **`serviceType.required_skill = ANY(technicians.skills)`**. *(Nếu rỗng $\rightarrow$ trả ngay `slots: []`, lý do không có kỹ thuật viên đủ chuyên môn trực ngày đó).*
   * **Tập Lịch hẹn đang giữ chỗ (`activeAppointments`):** Các dòng trong `appointments` (`Table 3`) của `dealershipId` có `status IN ('CONFIRMED', 'AWAITING_REASSIGNMENT', 'IN_PROGRESS')` giao thoa với ngày đang xét.
   * **Tập Khoảng khóa bận / bảo trì (`activeBlocks`):** Các dòng trong `resource_blocks` (`Table 4`) của `dealershipId` có `is_active = true` giao thoa với ngày đang xét.
3. **Bước 3 — Quét cửa sổ trượt liên tục (`Continuous Window Sweep`):**
   * Sinh các mốc bắt đầu ứng viên `slotStart` cách nhau mỗi `slot_step_minutes` (`30 phút`: `08:00`, `08:30`, `09:00`...) cho tới khi `slotStart + duration_minutes <= max(close_time)`.
   * Loại bỏ các mốc không thỏa điều kiện đặt trước tối thiểu:
     * Với `CUSTOMER`: `slotStart >= NOW() + 2 giờ` (`MIN_CUSTOMER_ADVANCE_MINUTES = 120`).
     * Với `SERVICE_ADVISOR` / `WORKSHOP_MANAGER` (nhận khách tại quầy): `slotStart >= NOW()`.
   * Với mỗi nửa khoảng `W = [slotStart, slotEnd)`:
     * Khoang `B` rảnh liên tục trên `W` khi: `B.open_time <= slotStart` VÀ `B.close_time >= slotEnd` VÀ **không giao thoa** với bất kỳ `appointment` hiệu lực nào của `B` VÀ **không giao thoa** với bất kỳ `resource_block` đang bật nào của `B`.
     * Kỹ thuật viên `T` rảnh liên tục trên `W` khi: `T.shift_start <= slotStart` VÀ `T.shift_end >= slotEnd` VÀ **không giao thoa** với bất kỳ `appointment` hiệu lực nào của `T` VÀ **không giao thoa** với bất kỳ `resource_block` đang bật nào của `T`.
     * Mốc `slotStart` khả dụng khi **`count(freeBays) >= 1` VÀ `count(freeQualifiedTechs) >= 1`**.

> **Vì sao xử lý bước 3 trong bộ nhớ NestJS nhanh và sạch hơn SQL lồng nhau phức tạp?**
> Một đại lý trong 1 ngày chỉ có khoảng `3–15 khoang`, `5–30 thợ` và `20–80 lịch hẹn`. Quét giao thoa trên RAM chỉ mất **`< 1ms`**, code TypeScript thuần khiết dễ đọc và cho phép viết Unit Test kiểm chứng từng ca biên (rảnh nửa chừng, tràn giờ đóng cửa, sát vách nửa khoảng `[)`) cực kỳ chính xác.

---

### 2.2. Thuật Toán 2: Đặt Lịch Nguyên Tử & Chống Deadlock (`BookingService.createAppointment`)

```mermaid
sequenceDiagram
    participant Client as Web / AI Chat / Lễ tân
    participant BookSvc as BookingService (NestJS)
    participant PG as PostgreSQL Transaction
    participant EventBus as Async EventEmitter -> Mailer

    Client->>BookSvc: POST /api/v1/appointments (dealershipId, vehicleId, serviceTypeId, startTime)
    BookSvc->>BookSvc: Kiểm tra quyền sở hữu Xe & Tương thích động cơ (Powertrain)
    BookSvc->>PG: BEGIN TRANSACTION
    BookSvc->>PG: 1. SELECT ... FROM bay_daily_schedules ORDER BY id ASC FOR UPDATE
    BookSvc->>PG: Kiểm tra lại các Khoang chưa vướng appointments & resource_blocks [startTime, endTime)
    alt Hết Khoang trống
        PG-->>BookSvc: Rollback
        BookSvc-->>Client: 409 Conflict (NO_SERVICE_BAY_AVAILABLE)
    end
    BookSvc->>PG: 2. SELECT ... FROM technician_daily_rosters (có required_skill) ORDER BY id ASC FOR UPDATE
    BookSvc->>PG: Lọc Thợ chưa vướng appointments & resource_blocks, xếp hạng Skill Conservation + Least-Loaded
    alt Hết Thợ đủ chuyên môn rảnh
        PG-->>BookSvc: Rollback
        BookSvc-->>Client: 409 Conflict (NO_QUALIFIED_TECHNICIAN_AVAILABLE)
    end
    BookSvc->>PG: 3. INSERT INTO appointments (status = CONFIRMED, arrival = UNVERIFIED)
    Note over PG: Chốt chặn vật lý: Composite FKs (Invariant #5) + EXCLUDE USING gist (Invariant #1, #2, #6)
    PG-->>BookSvc: COMMIT THÀNH CÔNG
    BookSvc--)EventBus: Phát sự kiện ngầm appointment.confirmed (Fire-and-Forget sau Commit)
    BookSvc-->>Client: 201 Created (Trả ngay bản ghi Appointment kèm Khoang & Thợ)
    EventBus->>EventBus: Render template & Gửi Email xác nhận qua Mailpit / Sandbox Log
```

#### Quy tắc Khóa Chống Deadlock & Xếp Hạng Tài Nguyên:
1. **Thứ tự khóa cố định (`Strict Lock Hierarchy`):** Mọi giao dịch đặt lịch hoặc điều phối lại đều bắt buộc khóa theo đúng thứ tự: **`bay_daily_schedules` (theo `id ASC`) trước $\rightarrow$ `technician_daily_rosters` (theo `id ASC`) sau**. Hai giao dịch chạy song song không bao giờ khóa chéo thứ tự nên triệt tiêu 100% nguy cơ Deadlock (`40P01`).
2. **Chiến lược chọn Kỹ thuật viên (`Skill Conservation` $\rightarrow$ `Least-Loaded`):**
   Khi có nhiều kỹ thuật viên hợp lệ cùng rảnh trong khung `[startTime, endTime)`, sắp xếp ứng viên theo:
   * **Tiêu chí 1 (`cardinality(skills) ASC`):** Chọn người có ít chứng chỉ phụ hơn trước (ví dụ gói `MAINT_MINOR_10K` cần `GENERAL_MAINTENANCE` sẽ chọn *Trần Văn Bình* có 1 chứng chỉ, để dành *Nguyễn Minh Tuấn* có chứng chỉ hiếm `EV_HIGH_VOLTAGE` cho khách xe điện đặt sau).
   * **Tiêu chí 2 (`total_booked_minutes_on_date ASC`):** Nếu bằng số lượng chứng chỉ, chọn người đang có ít phút làm việc hơn trong ngày hôm đó.
   * **Tiêu chí 3 (`technician_id ASC`):** Đảm bảo kết quả tất định (deterministic).
3. **Chiến lược chọn Khoang (`Balanced Bay Utilization`):**
   * Ưu tiên Khoang có tổng số phút đã đặt trong ngày ít nhất (`total_booked_minutes_on_date ASC`), sau đó theo `bay_code ASC`.

---

### 2.3. Phân Hệ Gửi Email Bất Đồng Bộ (`Async Notification Module`)

* **Công nghệ:** `@nestjs/event-emitter` (`@OnEvent('appointment.confirmed', { async: true })` và `@OnEvent('appointment.cancelled', { async: true })`) kết hợp `nodemailer`.
* **Nguyên tắc cô lập lỗi (`Fault Isolation`):**
  * Chỉ phát sự kiện **sau khi khối `prisma.$transaction(...)` đã hoàn tất `COMMIT`**.
  * Bên trong Listener bọc `try/catch` kèm tối đa `2` lần thử lại nhẹ (exponential backoff `500ms`, `1500ms`) và ghi structured log nếu SMTP không phản hồi — **tuyệt đối không làm crash tiến trình hoặc làm lỗi kết quả API đặt lịch**.
* **Cấu hình môi trường (`EMAIL_DISPATCH_MODE`):**
  * `SANDBOX`: Không gọi mạng ra ngoài, ghi nội dung email vào bộ đệm kiểm thử & structured log (mặc định khi chạy `npm test`).
  * `SMTP`: Gửi tới container **`axllent/mailpit`** trong `docker-compose.yml` (SMTP cổng `1025`, giao diện hộp thư Web tại `http://localhost:8025` để trình diễn trực quan trong Video Demo).
* **Nội dung Email gửi cho Chủ xe:**
  * *Khi chốt lịch (`appointment.confirmed`):* Mã đặt lịch (`bookingReference`), Tên Đại lý & Địa chỉ, Thông tin Xe (`make model - licensePlate`), Gói dịch vụ & Thời lượng, Khung giờ hẹn (quy đổi đúng múi giờ đại lý), Khoang sửa chữa & Kỹ thuật viên phụ trách, cùng lưu ý Lễ tân sẽ gọi xác nhận trước 1 giờ.
  * *Khi hủy lịch (`appointment.cancelled`):* Thông báo xác nhận lịch hẹn đã được hủy thành công kèm lý do (nếu có).

---

## Phần 3: Đặc Tả Chi Tiết Các RESTful APIs Của F3 (`OpenAPI Contract`)

Tiền tố chung: `/api/v1`

### Nhóm 1: Danh mục & Phương tiện (Phục vụ tra cứu trước khi đặt lịch)

| Method & Endpoint | Quyền truy cập | Mô tả & Quy tắc chính |
| :--- | :---: | :--- |
| `GET /dealerships` | `@Public()` | Trả danh sách đại lý đang mở (`id`, `code`, `name`, `address`, `timezone`, giờ mở cửa mặc định). |
| `GET /service-types` | `@Public()` | Trả danh sách 6 gói dịch vụ chuẩn (`id`, `code`, `name`, `durationMinutes`, `requiredSkill`, `compatiblePowertrains`, `estimatedPriceVnd`). Hỗ trợ filter `?powertrain=EV`. |
| `GET /vehicles/my` | `CUSTOMER` | Trả danh sách xe thuộc sở hữu của chủ xe đang đăng nhập. |
| `POST /vehicles` | `CUSTOMER`, `STAFF` | Thêm xe mới cho khách hàng (kiểm tra trùng `vin` / `licensePlate` $\rightarrow$ `409 Conflict`). |

### Nhóm 2: Tra cứu Khả dụng & Quản lý Lịch hẹn Cốt lõi

#### 1. `GET /api/v1/availability` — Tra cứu các khung giờ trống theo thời gian thực
* **Quyền truy cập:** `@Public()` (nếu có kèm token của `STAFF` thì cho phép xem cả các slot sát giờ hiện tại phục vụ khách `WALK_IN`).
* **Query Parameters:**
  * `dealershipId` (`UUID`, bắt buộc)
  * `serviceTypeId` (`UUID`, bắt buộc)
  * `date` (`YYYY-MM-DD`, bắt buộc)
  * `vehicleId` (`UUID`, tùy chọn — nếu có sẽ kiểm tra sớm tương thích `powertrain`)
* **Response `200 OK`:**
  ```json
  {
    "dealershipId": "uuid",
    "serviceType": {
      "id": "uuid",
      "code": "MAINT_MAJOR_40K",
      "durationMinutes": 120,
      "requiredSkill": "GENERAL_MAINTENANCE"
    },
    "date": "2026-12-05",
    "timezone": "Asia/Ho_Chi_Minh",
    "availableSlots": [
      {
        "startTime": "2026-12-05T02:00:00.000Z",
        "endTime": "2026-12-05T04:00:00.000Z",
        "localStartTime": "09:00",
        "localEndTime": "11:00",
        "availableBaysCount": 3,
        "availableTechniciansCount": 3
      }
    ]
  }
  ```

#### 2. `POST /api/v1/appointments` — Đặt lịch & Khóa tài nguyên nguyên tử
* **Quyền truy cập:** Đã đăng nhập (`CUSTOMER`, `SERVICE_ADVISOR`, `WORKSHOP_MANAGER`).
* **Request Body (`CreateAppointmentDto`):**
  * `dealershipId` (`UUID`)
  * `vehicleId` (`UUID`)
  * `serviceTypeId` (`UUID`)
  * `startTime` (`ISO 8601 TIMESTAMPTZ`, ví dụ `"2026-12-05T02:00:00.000Z"`)
  * `customerId` (`UUID`, tùy chọn — chỉ dùng khi Lễ tân/Quản lý đặt hộ khách; với `CUSTOMER` hệ thống luôn lấy từ `currentUser.sub`)
  * `customerNotes` (`string`, tùy chọn, tối đa `500` ký tự)
* **Responses:**
  * `201 Created`: Trả bản ghi `Appointment` trạng thái `CONFIRMED` kèm thông tin tóm tắt của `dealership`, `vehicle`, `serviceType`, `serviceBay` (`name`, `bayCode`) và `technician` (`fullName`, `employeeCode`).
  * `400 Bad Request`: `INVALID_TIME_WINDOW`, `OUTSIDE_BOOKING_HORIZON`, `INCOMPATIBLE_VEHICLE_POWERTRAIN`, `VEHICLE_CUSTOMER_MISMATCH`.
  * `403 Forbidden`: Khách hàng đặt xe của người khác hoặc Staff đặt lịch cho chi nhánh khác.
  * `404 Not Found`: Không tìm thấy `dealership`, `vehicle` hoặc `serviceType`.
  * `409 Conflict`: `NO_SERVICE_BAY_AVAILABLE`, `NO_QUALIFIED_TECHNICIAN_AVAILABLE`, hoặc `SLOT_CONFLICT` (khi thua cuộc đua đồng thời).

#### 3. `GET /api/v1/appointments` & `GET /api/v1/appointments/:id` — Xem danh sách / chi tiết lịch hẹn
* **Quyền truy cập:** Đã đăng nhập.
  * `CUSTOMER`: Tự động lọc cứng `customer_id = currentUser.sub`.
  * `STAFF`: Tự động lọc cứng `dealership_id = currentUser.dealershipId` (hỗ trợ filter theo `?date=YYYY-MM-DD&status=CONFIRMED`).

#### 4. `PATCH /api/v1/appointments/:id/cancel` — Hủy lịch & Giải phóng tài nguyên tức thì
* **Quyền truy cập:** Chủ xe sở hữu lịch hẹn đó hoặc Nhân sự thuộc đại lý của lịch hẹn đó.
* **Request Body (`CancelAppointmentDto`):** `{ reason?: string }`.
* **Xử lý:** Cho phép hủy khi `status IN ('CONFIRMED', 'AWAITING_REASSIGNMENT')`. Chuyển `status = 'CANCELLED'`, ghi `cancelled_at = NOW()`, giải phóng ngay lập tức `ServiceBay` & `Technician` (**Invariant #7**), và phát sự kiện gửi Email hủy lịch.
* **Responses:**
  * `200 OK`: Bản ghi `Appointment` đã chuyển sang `CANCELLED`.
  * `400 Bad Request`: Lịch hẹn đã `IN_PROGRESS` hoặc `COMPLETED` không thể hủy trực tiếp (`INVALID_STATUS_TRANSITION`).

---

## Phần 4: Tiêu Chí Nghiệm Thu Chặng F3 (Acceptance Criteria & Concurrency Tests)

Chặng `F3` là trọng tâm chấm điểm của toàn dự án và chỉ được coi là hoàn tất khi vượt qua đủ 8 bài kiểm thử tự động sau:

- [x] **AC1 — Happy Path & Skill Conservation:** Đặt gói `MAINT_MAJOR_40K` (`120 phút`, cần `GENERAL_MAINTENANCE`) tại Quận 7 lúc `09:00` trả `201 Created` (`CONFIRMED`), liên kết đúng 4 thực thể (**Invariant #5**), và hệ thống tự động gán thợ cơ bản *Trần Văn Bình* thay vì lấy thợ chuyên gia EV *Nguyễn Minh Tuấn*.
- [x] **AC2 — Partial Overlap / Mid-Slot Busy Rejection (Invariant #3):** Khi một kỹ thuật viên chỉ rảnh `09:00–10:00` nhưng đã có lịch lúc `10:00–11:00`, yêu cầu đặt gói `120 phút` lúc `09:00` không được chọn kỹ thuật viên này (và nếu là thợ duy nhất thì trả `409` và ẩn mốc `09:00` trên `GET /availability`).
- [x] **AC3 — Operating Hours & Holiday Enforcement (Invariant #3):** Đặt gói `120 phút` lúc `16:00` (tràn qua giờ đóng cửa `17:00`) hoặc đặt vào ngày cửa hàng nghỉ lễ (`CLOSED_HOLIDAY`) bị từ chối nhất quán.
- [x] **AC4 — Qualification & Powertrain Enforcement (Invariant #4):** Khi kỹ thuật viên duy nhất có chứng chỉ `EV_HIGH_VOLTAGE` đã kín lịch `09:00–12:00`, yêu cầu đặt thêm ca EV trùng giờ đó nhận `409 NO_QUALIFIED_TECHNICIAN_AVAILABLE` dù xưởng vẫn còn 2 khoang trống và 3 thợ thường rảnh; xe xăng `ICE` đặt gói EV bị chặn `400 INCOMPATIBLE_VEHICLE_POWERTRAIN`.
- [x] **AC5 — High-Concurrency Race Condition Stress Test (Invariant #6):** Dùng `Promise.all` bắn đồng thời **`20` requests** cùng đặt vào tài nguyên cuối cùng (1 khoang trống cuối hoặc 1 thợ EV duy nhất) tại cùng thời điểm $\rightarrow$ Kết quả bắt buộc: **đúng `1` request nhận `201 Created`**, **đúng `19` requests nhận `409 Conflict`**, **0 lỗi `500`**, và trong PostgreSQL chỉ tồn tại đúng `1` dòng `CONFIRMED`.
- [x] **AC6 — Zero Deadlock Under Mixed Concurrent Load:** Bắn đồng thời `20` requests hỗn hợp nhiều gói dịch vụ trong cùng một ngày tại Quận 7 $\rightarrow$ Không phát sinh lỗi PostgreSQL Deadlock (`40P01`) nhờ cơ chế khóa có thứ tự `ORDER BY id ASC FOR UPDATE`.
- [x] **AC7 — Instant Resource Release on Cancellation (Invariant #7):** Gọi `PATCH /appointments/:id/cancel` trên lịch hẹn vừa chiếm chỗ cuối ở `AC5` $\rightarrow$ Ngay lập tức `GET /availability` hiển thị lại khung giờ đó và một request `POST /appointments` mới đặt vào đúng khung giờ đó thành công `201 Created`.
- [x] **AC8 — Post-Commit Async Email & Fault Isolation:** Đặt lịch thành công kích hoạt gửi email xác nhận có đủ mã lịch hẹn, tên Khoang & Thợ; nếu giả lập SMTP ném lỗi thì API đặt lịch/hủy lịch vẫn trả `201`/`200` bình thường mà không làm rollback dữ liệu.
