# Operational & Database Runbook (Step-by-Step Full Picture)

Tài liệu này mô phỏng **từng bước biến đổi dữ liệu thật trong PostgreSQL** qua các tình huống vận hành từ đầu đến cuối, giúp hình dung chính xác **cột nào của bảng nào thay đổi** ở mỗi thao tác của Khách hàng, AI Chatbot, Lễ tân và Quản lý xưởng.

---

## Nguyên Tắc Cốt Lõi: Sự Phối Hợp Của 4 Bảng Vận Hành

Toàn bộ hoạt động hằng ngày xoay quanh **4 Bảng Vận Hành** với vai trò tách biệt rạch ròi:
1. **`Table 1` — `bay_daily_schedules` (Khung giờ mở Khoang theo ngày):** Sinh sẵn 60 ngày tới, cho biết ngày đó Khoang mở cửa từ mấy giờ đến mấy giờ (`OPEN`) hay nghỉ lễ (`CLOSED_HOLIDAY`).
2. **`Table 2` — `technician_daily_rosters` (Ca trực chuẩn của Thợ theo ngày):** Sinh sẵn 60 ngày tới, cho biết ngày đó Kỹ thuật viên đi làm (`SCHEDULED` / `ON_DUTY`) hay nghỉ ốm cả ngày (`SICK_LEAVE`).
3. **`Table 3` — `appointments` (Sổ Lịch Hẹn Khách Hàng):** Chỉ lưu lịch hẹn thật gắn đủ 4 đối tượng (`Customer + Vehicle + Bay + Technician`). **Chỉ mang trạng thái `CONFIRMED` khi hội đủ cả 3 yếu tố: Có Khoang hợp lệ + Có Thợ đủ kỹ năng hợp lệ + Không trùng giờ.**
4. **`Table 4` — `resource_blocks` (Khoảng thời gian bận / bảo trì theo giờ — `Block Time`):** Khi Lễ tân hoặc Quản lý cần khóa lẻ **1–2 tiếng trong ngày** (ví dụ bảo trì cầu nâng `13:00–14:30` hoặc thợ bận việc riêng `08:00–10:00`) thay vì khóa chết cả ngày.

---

## Trạng Thái Nền Ban Đầu (Trước khi có khách đặt lịch)

Tại **Chi nhánh Quận 7 (`HCM_Q7`)** ngày `2026-12-05` và `2026-12-06`:
* **`Table 1` (`bay_daily_schedules`):** `Bay #1` (`08:00–17:00`, `OPEN`), `Bay #2` (`08:00–17:00`, `OPEN`).
* **`Table 2` (`technician_daily_rosters`):**
  * **Trần Văn Bình** (`[GENERAL_MAINTENANCE]`, `08:00–17:00`, `SCHEDULED`)
  * **Lê Hoàng Nam** (`[GENERAL_MAINTENANCE, BRAKE_CHASSIS]`, `08:00–17:00`, `SCHEDULED`)
  * **Phạm Quốc Khánh** (`[DIAGNOSTICS, BRAKE_CHASSIS]`, `08:00–17:00`, `SCHEDULED`)
  * **Nguyễn Minh Tuấn** (`[GENERAL_MAINTENANCE, EV_HIGH_VOLTAGE]`, `08:00–17:00`, `SCHEDULED`)
* **`Table 3` (`appointments`):** *(0 dòng)*
* **`Table 4` (`resource_blocks`):** *(0 dòng)*

---

## TH1: Vòng Đời Chuẩn Của 1 Lịch Hẹn (Đặt lịch $\rightarrow$ Trước 1h $\rightarrow$ Khách đến $\rightarrow$ Hoàn thành)

### Bước 1.1: Khách hàng (Anh Minh) đặt gói Bảo dưỡng 40.000 km (`120 phút`) lúc `09:00` ngày `05/12`
* **Hành động:** Anh Minh bấm chốt trên Web (hoặc xác nhận qua AI Chat) $\rightarrow$ `POST /api/v1/appointments`.
* **Xử lý DB:** Khóa dòng ngày `05/12` trên `Table 1` & `Table 2`, kiểm tra không vướng `Table 3` & `Table 4`. Hệ thống chọn **`Bay #1`** + **`Trần Văn Bình`** (ưu tiên thợ 1 bằng cấp để giữ thợ chuyên sâu cho ca sau) và ghi vào **`Table 3`** (`COMMIT` xong bắn Email xác nhận):
  | `ref` | `customer` & `vehicle` | `bay` | `technician` | `time_window` | `status` | `arrival_confirmation_status` |
  | :--- | :--- | :---: | :--- | :---: | :---: | :---: |
  | `KLP-001` | Anh Minh (`Honda CR-V`) | **`Bay #1`** | **`Trần Văn Bình`** | **`09:00–11:00`** | **`CONFIRMED`** | **`UNVERIFIED`** |
  *(Lưu ý: `Table 1` và `Table 2` vẫn giữ nguyên `OPEN` / `SCHEDULED` để khung `11:00–17:00` tiếp tục nhận xe khác).*

### Bước 1.2: Trước giờ hẹn 1 tiếng (`08:00` sáng `05/12`), Lễ tân Chị Lan gọi xác nhận
* **Nhánh 1.2A (Khách xác nhận đang tới):** Chị Lan bấm `PATCH /appointments/:id/verify-arrival`.
  * **`Table 3`:** `status` giữ nguyên `'CONFIRMED'`, cột phụ `arrival_confirmation_status` đổi sang **`'VERIFIED'`**, `verified_at = '08:02'`.
* **Nhánh 1.2B (Khách báo bận xin hủy):** Chị Lan bấm `PATCH /appointments/:id/cancel`.
  * **`Table 3`:** `status` đổi sang **`'CANCELLED'`**, `cancelled_at = '08:02'`.
  * **Hệ quả tức thì (Invariant #7):** `Bay #1` và `Trần Văn Bình` lập tức trống trở lại ở khung `09:00–11:00` để chị Lan nhận xe khách vãng lai đứng ngoài cổng!

### Bước 1.3: Đúng `09:00`, khách mang xe vào cầu nâng
* **Hành động:** Bấm nhận xe `PATCH /appointments/:id/status` (`{ "status": "IN_PROGRESS" }`). *(Chỉ cho phép khi lịch đang `CONFIRMED`)*.
* **`Table 3`:** `status` đổi từ `'CONFIRMED'` $\rightarrow$ **`'IN_PROGRESS'`**.

### Bước 1.4: Đúng `11:00`, làm xong và bàn giao xe
* **Hành động:** Bấm hoàn tất `PATCH /appointments/:id/status` (`{ "status": "COMPLETED" }`).
* **`Table 3`:** `status` đổi từ `'IN_PROGRESS'` $\rightarrow$ **`'COMPLETED'`** (lưu vĩnh viễn vào lịch sử xe).

---

## TH2: Khách Đặt Trước 1 Tuần $\rightarrow$ Kỹ Thuật Viên Bận / Nghỉ Ốm $\rightarrow$ Manager Điều Phối Thủ Công

### Kịch bản 2A: Có kỹ thuật viên khác đủ chứng chỉ thay thế (`CONFIRMED` $\rightarrow$ `AWAITING_REASSIGNMENT` $\rightarrow$ `CONFIRMED`)

1. **Ngày `29/11` (Đặt trước 1 tuần cho ngày `06/12`):**
   * Khách đặt gói `BRAKE_SUSPENSION` (`09:00–10:30` ngày `06/12`, cần chứng chỉ `BRAKE_CHASSIS`).
   * **`Table 3`:** Lưu lịch `KLP-002` với `Bay #1` + **`Phạm Quốc Khánh`**, `status = 'CONFIRMED'`.
2. **Sáng `06/12` lúc `07:30` — Thợ Khánh báo nghỉ (Cả ngày hoặc theo giờ):**
   * Manager Anh Hùng bấm báo nghỉ cho Khánh (`PATCH /operations/rosters/technicians/:id` sang `SICK_LEAVE`, hoặc tạo `Block Time` `STAFF_UNAVAILABLE` buổi sáng ở `Table 4`).
   * **Biến đổi DB tức thì (Hệ thống KHÔNG tự gán ngầm thợ khác):**
     * **`Table 2` (hoặc `Table 4`):** Khóa lịch của **Khánh** để khách mới không đặt vào Khánh được nữa.
     * **`Table 3`:** Vì thợ phụ trách không còn khả dụng, lịch `KLP-002` **hạ trạng thái** từ `'CONFIRMED'` xuống **`'AWAITING_REASSIGNMENT'`** (`reassignment_reason = 'TECHNICIAN_SICK_LEAVE'`). *(Trong lúc này, **`Bay #1` vẫn tiếp tục được giữ khóa** cho `KLP-002` để khách khác không cướp mất cầu nâng!).*
3. **Lúc `07:32` — Manager Anh Hùng mở Dashboard chọn thợ thay thế thủ công:**
   * Lịch `KLP-002` sáng màu Vàng cam trong mục `awaitingReassignmentQueue`.
   * Anh Hùng bấm xem ứng viên (`GET /appointments/:id/replacement-options`) $\rightarrow$ Hệ thống lọc ra **`Lê Hoàng Nam`** (đang đi làm, có chứng chỉ `BRAKE_CHASSIS`, rảnh `09:00–10:30`).
   * Anh Hùng chọn **Lê Hoàng Nam** và bấm Xác nhận (`POST /appointments/:id/reassign`).
   * **Biến đổi DB tại `Table 3`:** Kiểm tra đạt đủ lại cả 3 điều kiện $\rightarrow$ Cập nhật `technician_id = Lê Hoàng Nam`, xóa `reassignment_reason = NULL`, và chuyển `status` từ `'AWAITING_REASSIGNMENT'` trở lại **`'CONFIRMED'`**!

---

### Kịch bản 2B: Thợ Chuyên Gia EV Duy Nhất Nghỉ Ốm — Không Có Người Đủ Khả Năng Thay Thế

1. **Ngày `29/11`:** Khách xe điện **VinFast VF8** đặt gói `EV_HV_BATTERY_DIAG` (`09:00–12:00` ngày `06/12`, cần `EV_HIGH_VOLTAGE`) $\rightarrow$ Gắn `Bay #2` + **`Nguyễn Minh Tuấn`**, `status = 'CONFIRMED'`.
2. **Sáng `06/12` lúc `07:30` — Anh Tuấn báo nghỉ ốm:**
   * **`Table 2`:** Dòng của **Nguyễn Minh Tuấn** đổi sang `'SICK_LEAVE'`.
   * **`Table 3`:** Lịch `KLP-EV99` chuyển từ `'CONFIRMED'` xuống **`'AWAITING_REASSIGNMENT'`**.
3. **Lúc `07:35` — Manager kiểm tra điều phối:**
   * Gọi `GET /replacement-options` trả về **`eligibleTechnicians: []`** *(0 kỹ thuật viên có bằng `EV_HIGH_VOLTAGE` rảnh hôm nay)*.
   * Nếu Manager cố gán sang thợ bảo dưỡng thường (*Trần Văn Bình*) $\rightarrow$ Backend chặn ngay `400 SKILL_MISMATCH` (**Invariant #4**), lịch hẹn **giữ nguyên ở `'AWAITING_REASSIGNMENT'`** (tuyệt đối không cho lên `CONFIRMED` ảo và chặn không cho bấm `IN_PROGRESS`).
4. **Lối ra hợp lệ (Lễ tân Chị Lan gọi khách thương lượng):**
   * **Phương án 1 (Khách đồng ý dời sang `09:00` ngày `07/12` khi Tuấn đi làm lại):** Gọi `POST /appointments/:id/reschedule` $\rightarrow$ Đủ Khoang + Thợ Tuấn ở ngày `07/12` $\rightarrow$ Cập nhật ngày giờ mới và chuyển `status` về lại **`'CONFIRMED'`**!
   * **Phương án 2 (Khách xin hủy):** Gọi `PATCH /appointments/:id/cancel` $\rightarrow$ Chuyển `status` sang **`'CANCELLED'`**, nhả luôn `Bay #2` cho khách khác!

---

## Các Trường Hợp Thực Tế Quan Trọng Khác (TH3 – TH6)

### TH3: Cầu Nâng `Bay #1` Chỉ Bảo Trì 2 Tiếng Buổi Chiều (`Block Time` — Không Khóa Cả Ngày!)
* **Bối cảnh:** Lúc `10:00` sáng ngày `05/12`, phát hiện van thủy lực `Bay #1` cần đội kỹ thuật vào bảo dưỡng từ **`13:30 – 15:30`** (sáng `08:00–13:30` và chiều muộn `15:30–17:00` vẫn dùng tốt). Trên `Bay #1` đang có lịch `KLP-005` (`CONFIRMED`) của khách lúc `14:00–15:00`.
* **Bước 3.1 — Lễ tân / Manager tạo `Block Time` (`POST /api/v1/operations/resource-blocks`):**
  * **`Table 4` (`resource_blocks`):** Thêm 1 dòng mới (`service_bay_id = Bay #1`, `technician_id = NULL`, `13:30–15:30`, `block_type = 'MAINTENANCE'`). *(Bảng `Table 1` vẫn giữ `OPEN` nên các ca sáng và cuối chiều trên `Bay #1` không hề bị ảnh hưởng!)*
  * **`Table 3` (`appointments`):** Phát hiện `KLP-005` (`14:00–15:00`) bị đè bởi Block Time $\rightarrow$ Tự động chuyển `KLP-005` sang **`'AWAITING_REASSIGNMENT'`** (`reassignment_reason = 'BAY_MAINTENANCE_BLOCK'`). *(Kỹ thuật viên của `KLP-005` vẫn được giữ khóa!).*
* **Bước 3.2 — Manager bấm đổi Khoang thủ công cho `KLP-005`:**
  * Mở `KLP-005`, chọn **`Bay #2`** (đang trống lúc `14:00–15:00`) qua `POST /appointments/:id/reassign` $\rightarrow$ Cập nhật `service_bay_id = Bay #2` và bật xanh `status` trở lại **`'CONFIRMED'`**!

---

### TH4: Khách Đặt Lịch Qua AI Chatbot (AWS Bedrock + RAG)
* **Lượt 1 (Khách hỏi dò):** *"Xe CR-V của anh chạy 4 vạn km, sáng thứ 7 tuần sau Quận 7 rảnh không?"* $\rightarrow$ AI tra `service_guidelines` ra gói `MAINT_MAJOR_40K` (`120 phút`) và gọi `AvailabilityService` đọc `Table 1, 2, 3, 4` (**`0` thay đổi trong DB**). Báo còn trống `09:00–11:00` và hỏi xác nhận.
* **Lượt 2 (Khách gõ *"OK chốt 9h nhé"*):** Gọi `BookingService.createAppointment()` qua `Return of Control` $\rightarrow$ Ghi dòng `CONFIRMED` (`booking_channel = 'AI_CHAT'`) vào `Table 3` và bắn Email xác nhận!

---

### TH5: Hai Khách Bấm Chốt Cùng 1 Mili-giây Vào Cầu Nâng Cuối Cùng (Race Condition)
* Khách A (Web) và Khách B (AI Chat) cùng chốt lúc `10:00:00.001` vào khoang trống cuối cùng `Bay #2`:
  * Transaction Khách A khóa `FOR UPDATE` trước `0.2ms` $\rightarrow$ Ghi `Table 3` (`CONFIRMED`, `201 Created`).
  * Transaction Khách B đọc lại thấy `Bay #2` đã kín $\rightarrow$ Rollback trả `409 Conflict` (AI tự động gợi ý khung giờ trống kế tiếp cho Khách B).

---

### TH6: Khách Chat Hỏi Hạng Mục Ngoài Phạm Vi (Đồng Sơn Tai Nạn / Độ Xe)
* AI tra `service_guidelines` thấy `is_bookable_online = false` $\rightarrow$ Giải thích quy trình giám định trực tiếp tại xưởng, không ghi dữ liệu sai quy chuẩn vào `Table 3`.
