# Feature Spec F4: Workshop Operations Backend & Rolling Scheduler

* **Feature ID:** `F4`
* **Trạng thái:** `DONE` (Đã triển khai & vượt qua 100% E2E Tests `AC1`–`AC7`)
* **Phụ thuộc:** [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md), [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/context/features/F2-auth-login-register.md), [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/context/features/F3-core-availability-and-booking-engine.md)
* **Mục tiêu cốt lõi:** Hoàn thiện toàn bộ tầng Backend vận hành xưởng cho **Lễ tân (`Service Advisor`)** và **Quản lý xưởng (`Workshop Manager`)**: cung cấp dữ liệu tổng hợp cho Dashboard ngày, xác nhận khách trước 1 giờ, tạo khoảng thời gian bận/bảo trì trong ngày (`Block Time` — `resource_blocks`), và luồng **Điều phối thủ công có gợi ý (`AWAITING_REASSIGNMENT` $\rightarrow$ `CONFIRMED`)** bảo toàn tuyệt đối 7 Invariants, cùng Cronjob cuốn chiếu 60 ngày hằng đêm.

---

## Phần 1: Design Thinking — Kiểm Soát Vận Hành Xưởng Trung Thực & Linh Hoạt

### 1. Empathize (Nỗi đau thực tế của Chị Lan & Anh Hùng)
* **Lễ tân — Chị Lan (`SERVICE_ADVISOR`):**
  * Cần nhìn rõ danh sách lịch hẹn sắp bắt đầu trong 60 phút (`preArrivalQueue`) để gọi xác nhận hoặc hủy giải phóng chỗ cho khách vãng lai.
  * Khi một cầu nâng cần dọn dẹp/kiểm tra kỹ thuật trong `1.5 tiếng` buổi chiều (`13:00–14:30`), chị Lan hoặc anh Hùng muốn **tạo 1 khoảng khóa giờ (`Block Time`)** đúng `13:00–14:30` thay vì phải đóng cả cầu nâng suốt ngày làm mất doanh thu buổi sáng.
* **Quản lý xưởng — Anh Hùng (`WORKSHOP_MANAGER`):**
  * **Kiểm soát điều phối nhân sự:** Khi Kỹ thuật viên báo nghỉ ốm cả ngày (`SICK_LEAVE`), ngưng làm việc (`is_active = false`), hoặc xin nghỉ việc riêng 2 tiếng (`Block Time`), anh Hùng **không muốn hệ thống tự ý bốc đại thợ khác gán ngầm**. Anh muốn các lịch hẹn bị ảnh hưởng chuyển rõ sang trạng thái **`AWAITING_REASSIGNMENT` (Chờ điều phối lại)** để anh tự chọn người thay thế từ danh sách thợ đủ tiêu chuẩn.
  * **Tính trung thực của trạng thái `CONFIRMED`:** Một lịch hẹn chỉ được mang trạng thái `CONFIRMED` khi thực sự hội đủ cả 3 yếu tố: **Có Khoang mở + Có Kỹ thuật viên đủ chứng chỉ đi làm + Không trùng/không dính Block Time**. Nếu không có thợ nào đủ bằng cấp thay thế (ví dụ thợ EV duy nhất nghỉ ốm), lịch phải giữ ở `AWAITING_REASSIGNMENT` để Lễ tân gọi khách thương lượng **Dời giờ (`Reschedule`)** hoặc **Hủy (`CANCELLED`)**.

### 2. Define (3 Quy tắc Vàng của Phân hệ Vận hành F4)
1. **Bảo vệ tài nguyên lành lặn khi chờ điều phối (`Partial Resource Hold`):** Khi lịch hẹn lùi từ `CONFIRMED` về `AWAITING_REASSIGNMENT` (ví dụ chỉ vì Thợ nghỉ ốm), chiếc Cầu nâng (`ServiceBay`) của lịch đó **vẫn tiếp tục được giữ khóa** để khách mới trên mạng không đặt đè mất cầu nâng trong lúc Manager đang chọn thợ mới.
2. **Kiểm định lại đủ 3 trụ cột trước khi quay về `CONFIRMED` (`3-Pillar Re-Confirmation Gate`):** Khi Manager bấm gán Thợ mới (hoặc Khoang mới), hệ thống kiểm tra đồng thời cả Khoang lẫn Thợ trên khung giờ đó. Đạt đủ 100% mới chuyển trạng thái về `CONFIRMED`; nếu thiếu kỹ năng hoặc trùng giờ thì từ chối và giữ nguyên ở `AWAITING_REASSIGNMENT`.
3. **Cronjob bất biến (`Non-Destructive Rolling Job`):** Job chạy mỗi đêm chỉ điền thêm ngày còn thiếu cho đủ cửa sổ 60 ngày (`INSERT ... ON CONFLICT DO NOTHING`), không bao giờ ghi đè trạng thái ca trực hay `Block Time` đã tạo.

---

## Phần 2: Thiết Kế Kỹ Thuật — Block Time & Điều Phối Thủ Công (`Manual Re-assign`)

### 2.1. Luồng Phát Sinh Sự Cố (`Block Time` / `SICK_LEAVE`) & Điều Phối Lại Thủ Công

```mermaid
flowchart TD
    Trigger["Sự cố: Tạo Block Time (resource_blocks) cho Khoang/Thợ HOẶC Đổi Roster sang SICK_LEAVE / Inactive"] --> Tx1["Transaction 1: Ghi Block Time / Roster mới -> Chặn ngay mọi lịch đặt mới vào khung giờ đó"]
    Tx1 --> Downgrade["Tìm các appointments CONFIRMED bị ảnh hưởng -> Chuyển status = AWAITING_REASSIGNMENT + ghi reassignment_reason"]

    Downgrade --> Dashboard["Trên Dashboard: Lịch hiện cảnh báo vàng/đỏ trong awaitingReassignmentQueue"]
    Dashboard --> FetchOpts["Manager bấm vào lịch -> Gọi GET /appointments/:id/replacement-options"]
    FetchOpts --> Options{"Có Thợ đủ required_skill & Khoang trống cùng giờ?"}

    Options -- "Có ứng viên hợp lệ" --> ManualPick["Manager chọn Thợ/Khoang từ danh sách -> Gọi POST /appointments/:id/reassign"]
    ManualPick --> Verify3["Transaction 2: Khóa dòng theo thứ tự ID + Kiểm tra đủ 3 điều kiện (Khoang + Thợ đúng skill + Không dính Block)"]
    Verify3 -- "Hợp lệ 100%" --> BackConfirmed["Cập nhật Thợ/Khoang mới + Đổi status = CONFIRMED"]

    Options -- "0 ứng viên đủ điều kiện (VD: Hết thợ EV)" --> CallCust["Giữ nguyên AWAITING_REASSIGNMENT -> Lễ tân gọi khách thương lượng"]
    CallCust -- "Khách đồng ý giờ/ngày khác" --> Resched["POST /appointments/:id/reschedule -> Đủ 3 điều kiện ở giờ mới -> Đổi status = CONFIRMED"]
    CallCust -- "Khách không dời được, xin hủy" --> Cancel["PATCH /appointments/:id/cancel -> status = CANCELLED (Nhả toàn bộ tài nguyên)"]
```

### 2.2. Đảm Bảo Thứ Tự Khóa Chống Deadlock Đồng Nhất Với `F3`
Đồ thị hướng khóa (Lock DAG) thống nhất toàn hệ thống:
$$\text{bay\_daily\_schedules (id ASC)} \longrightarrow \text{technician\_daily\_rosters (id ASC)} \longrightarrow \text{appointments}$$

* Khi thực hiện `POST /appointments/:id/reassign` hoặc `POST /appointments/:id/reschedule`, giao dịch luôn khóa dòng ngày trên `bay_daily_schedules` trước, `technician_daily_rosters` sau (theo `id ASC`), rồi mới cập nhật `appointments` $\rightarrow$ **0% nguy cơ Deadlock (`40P01`)** kể cả khi chạy song song với khách hàng đang đặt lịch ở `F3`.

### 2.3. Thiết Kế `RollingRosterScheduler` (Cronjob Cuốn Chiếu 60 Ngày)
* **Kích hoạt:** Tự động lúc `00:05:00` hằng đêm (`@Cron('0 5 0 * * *')`), khi khởi động app (`OnApplicationBootstrap`), và qua API thủ công `POST /api/v1/operations/rosters/sync`.
* **Thực thi (`syncRollingHorizon(60)`):** Sinh các dòng còn thiếu trong khoảng `[today .. today + 60]` cho `bay_daily_schedules` và `technician_daily_rosters` theo giờ mở cửa mặc định & bảng `dealership_holidays` bằng `INSERT ... ON CONFLICT DO NOTHING` (`~15–30ms`).

---

## Phần 3: Đặc Tả Chi Tiết Các RESTful APIs Của F4 (`OpenAPI Contract`)

Tiền tố chung: `/api/v1` (Mọi API dưới đây đều kiểm tra cứng `dealership_id = currentUser.dealershipId`).

### 1. `GET /api/v1/operations/dashboard/daily` — Dữ liệu Tổng hợp Dashboard Ngày
* **Quyền truy cập:** `SERVICE_ADVISOR`, `WORKSHOP_MANAGER`.
* **Query Parameters:** `date` (`YYYY-MM-DD`, mặc định hôm nay theo múi giờ đại lý).
* **Response `200 OK`:**
  * `dealership`: Thông tin chi nhánh & khung giờ mở cửa.
  * `metrics`: `confirmedCount`, `awaitingReassignmentCount`, `pendingPreArrivalCount`, `bayUtilizationRate`.
  * `bayRows`: Danh sách dòng Khoang (`Table 1`) kèm mảng `appointments[]` VÀ mảng **`resourceBlocks[]`** (`Table 4` — để UI vẽ khối Block Time bảo trì ngay trên hàng Khoang).
  * `technicianRows`: Danh sách dòng Kỹ thuật viên (`Table 2`) kèm mảng `appointments[]` VÀ mảng **`resourceBlocks[]`** (`Table 4` — để UI vẽ khối Block Time nghỉ ngắn hạn ngay trên hàng Thợ).
  * `preArrivalQueue`: Danh sách lịch `CONFIRMED` + `UNVERIFIED` sắp tới giờ hẹn trong 60–90 phút kèm SĐT khách.
  * `awaitingReassignmentQueue`: Danh sách toàn bộ lịch đang có `status = 'AWAITING_REASSIGNMENT'` kèm `reassignmentReason` chờ Manager điều phối.

---

### 2. Nhóm API Quản Lý Khoảng Thời Gian Bận (`Block Time` — `Table 4`)

#### A. `POST /api/v1/operations/resource-blocks` — Tạo Block Time cho Khoang hoặc Kỹ thuật viên
* **Quyền truy cập:** `SERVICE_ADVISOR`, `WORKSHOP_MANAGER`.
* **Request Body (`CreateResourceBlockDto`):**
  * `serviceBayId`?: `UUID` *(Truyền đúng 1 trong 2: `serviceBayId` hoặc `technicianId`)*
  * `technicianId`?: `UUID`
  * `startTime`: `ISO 8601 TIMESTAMPTZ`
  * `endTime`: `ISO 8601 TIMESTAMPTZ`
  * `blockType`: `'MAINTENANCE' | 'STAFF_UNAVAILABLE' | 'BREAK'`
  * `reason`: `string` (ví dụ: `"Bảo trì van thủy lực cầu nâng #1"`)
* **Xử lý nguyên tử trong Transaction:**
  1. Lưu bản ghi mới vào `resource_blocks` (`is_active = true`). Từ thời điểm này, mọi yêu cầu `GET /availability` và `POST /appointments` giao thoa với `[startTime, endTime)` trên tài nguyên đó sẽ bị chặn.
  2. Tìm mọi lịch hẹn `CONFIRMED` chưa bắt đầu giao thoa với `[startTime, endTime)` trên Khoang/Thợ đó $\rightarrow$ Chuyển `status` sang **`'AWAITING_REASSIGNMENT'`** và ghi `reassignment_reason`.
* **Response `201 Created`:** Trả bản ghi `resourceBlock` kèm danh sách `impactedAppointments[]` đã chuyển sang `AWAITING_REASSIGNMENT`.

#### B. `DELETE /api/v1/operations/resource-blocks/:id` — Gỡ bỏ Block Time (Khi sửa xong cầu nâng sớm)
* **Quyền truy cập:** `SERVICE_ADVISOR`, `WORKSHOP_MANAGER`.
* **Xử lý:** Đổi `is_active = false` để mở lại khung giờ đó cho khách đặt mới.

---

### 3. Nhóm API Quản Lý Ca Trực Ngày & Điều Phối Thủ Công (`Manual Re-assign`)

#### A. `PATCH /api/v1/operations/rosters/technicians/:rosterId` — Báo nghỉ ốm nguyên ngày (`SICK_LEAVE` / `OFF`)
* **Quyền truy cập:** `WORKSHOP_MANAGER`.
* **Request Body:** `{ attendanceStatus: 'SCHEDULED' | 'ON_DUTY' | 'SICK_LEAVE' | 'OFF', absenceReason?: string }`.
* **Xử lý:** Khi chuyển sang `SICK_LEAVE` hoặc `OFF`, cập nhật `Table 2` và chuyển toàn bộ lịch `CONFIRMED` chưa bắt đầu của kỹ thuật viên đó trong ngày sang **`AWAITING_REASSIGNMENT`** (`reassignment_reason = 'TECHNICIAN_SICK_LEAVE'`), trả về danh sách `impactedAppointments[]`. *(Tương tự nếu vô hiệu hóa nhân viên `PATCH /operations/technicians/:id/active` với `isActive = false`)*.

#### B. `GET /api/v1/appointments/:id/replacement-options` — Lấy danh sách Thợ & Khoang hợp lệ để đổi thủ công
* **Quyền truy cập:** `SERVICE_ADVISOR`, `WORKSHOP_MANAGER`.
* **Xử lý:** Quét khung `[start_time, end_time)` và `required_skill` của lịch hẹn `:id`, trả về:
  * `eligibleTechnicians[]`: Các thợ cùng chi nhánh, đang trực, có đủ `required_skill`, không vướng lịch hẹn khác và không vướng `resource_blocks` (sắp xếp gợi ý theo *Skill Conservation + Least-Loaded*).
  * `eligibleBays[]`: Các khoang cùng chi nhánh, đang mở, không vướng lịch hẹn khác và không vướng `resource_blocks`.

#### C. `POST /api/v1/appointments/:id/reassign` — Manager xác nhận gán thủ công Thợ / Khoang mới
* **Quyền truy cập:** `WORKSHOP_MANAGER`.
* **Request Body (`ManualReassignDto`):** `{ technicianId?: UUID, serviceBayId?: UUID }` *(ít nhất 1 trường)*.
* **Xử lý nguyên tử:**
  * Khóa dòng theo thứ tự chuẩn, kiểm tra cặp `(finalBayId, finalTechnicianId)` thỏa mãn trọn vẹn **cả 3 điều kiện** (Khoang mở không dính Block/trùng + Thợ đang trực có đủ `required_skill` không dính Block/trùng).
  * Nếu hợp lệ 100%: Cập nhật `technician_id` / `service_bay_id`, xóa `reassignment_reason = null`, và chuyển `status = 'CONFIRMED'`.
  * Nếu chọn người thiếu kỹ năng hoặc bận giờ đó: Rollback trả `400 SKILL_MISMATCH` hoặc `409 RESOURCE_UNAVAILABLE` — lịch hẹn **giữ nguyên trạng thái cũ (`AWAITING_REASSIGNMENT`)**.

#### D. `POST /api/v1/appointments/:id/reschedule` — Dời lịch hẹn sang khung giờ mới (Khi không có thợ thay thế cùng giờ)
* **Quyền truy cập:** `CUSTOMER` (chính chủ), `SERVICE_ADVISOR`, `WORKSHOP_MANAGER`.
* **Request Body:** `{ newStartTime: ISO8601 }`.
* **Xử lý:** Chạy đúng bộ cấp phát nguyên tử của `F3` trên khung `[newStartTime, newStartTime + duration)` $\rightarrow$ Nếu tìm được cặp `(Khoang + Thợ đủ chứng chỉ)` hợp lệ ở giờ mới, cập nhật sang giờ mới + cặp tài nguyên mới và đặt `status = 'CONFIRMED'`, `arrival_confirmation_status = 'UNVERIFIED'`.

---

### 4. Nhóm API Lễ Tân Xác Nhận Trước 1h, Tiến Độ Xưởng & Nghỉ Lễ
* `PATCH /api/v1/appointments/:id/verify-arrival`: Chỉ cho phép khi `status === 'CONFIRMED'` $\rightarrow$ đổi `arrival_confirmation_status = 'VERIFIED'`.
* `PATCH /api/v1/appointments/:id/status`: Chỉ cho phép `CONFIRMED -> IN_PROGRESS` và `IN_PROGRESS -> COMPLETED`. *(Nếu lịch đang ở `AWAITING_REASSIGNMENT` chưa có thợ/khoang hợp lệ mà bấm `IN_PROGRESS` sẽ bị chặn ngay `400 APPOINTMENT_AWAITING_REASSIGNMENT`!)*.
* `POST /api/v1/operations/holidays`: Thêm ngày nghỉ lễ; nếu ngày đó đã có lịch hẹn hiệu lực thì trả `409 HAS_ACTIVE_APPOINTMENTS` để xưởng dời/hủy cho khách trước.
* `POST /api/v1/operations/rosters/sync`: Kích hoạt chạy ngay Rolling Job 60 ngày.

---

## Phần 4: Tiêu Chí Nghiệm Thu Chặng F4 (Acceptance Criteria & Automated Tests)

- [x] **AC1 — Intraday Block Time (`resource_blocks`):** Tạo Block Time bảo trì `Bay #1` từ `13:00–14:30` chỉ khóa đúng khoảng `13:00–14:30` trên `Bay #1`; các khung `08:00–12:00` và `15:00–17:00` của `Bay #1` vẫn đặt lịch bình thường; bảng `appointments` không bị chèn dòng rỗng vi phạm Invariant #5.
- [x] **AC2 — Downgrade to `AWAITING_REASSIGNMENT` & Partial Resource Hold:** Khi Thợ Khánh đang có lịch `CONFIRMED` (`09:00–10:30` trên `Bay #1`) mà bị báo `SICK_LEAVE` (hoặc tạo `STAFF_UNAVAILABLE` Block Time đè vào `09:00–10:30`), lịch tự động đổi sang `status = 'AWAITING_REASSIGNMENT'`, đồng thời `Bay #1` vẫn được giữ khóa không bị khách mới chiếm mất.
- [x] **AC3 — Manual Re-assign Back to `CONFIRMED`:** Gọi `GET /replacement-options` trả đúng danh sách thợ đủ `required_skill` đang rảnh; Manager gọi `POST /reassign` chọn Thợ Nam hợp lệ $\rightarrow$ Lịch cập nhật sang Thợ Nam và chuyển `status` từ `AWAITING_REASSIGNMENT` về lại `CONFIRMED`.
- [x] **AC4 — Strict Qualification Guard Keeps `AWAITING_REASSIGNMENT` (Invariant #4):** Khi Thợ Tuấn (chuyên gia EV duy nhất) nghỉ ốm khiến ca `EV_HV_BATTERY_DIAG` về `AWAITING_REASSIGNMENT`, `GET /replacement-options` trả `eligibleTechnicians: []`; nếu cố gọi `POST /reassign` gán sang thợ thường thì bị chặn `400 SKILL_MISMATCH` và lịch vẫn giữ nguyên ở `AWAITING_REASSIGNMENT` (cấm lên `CONFIRMED` và cấm bấm `IN_PROGRESS`).
- [x] **AC5 — Resolution via Reschedule or Cancel:** Với ca EV không có người thay trong ngày ở `AC4`, gọi `POST /reschedule` sang ngày hôm sau (khi Thợ Tuấn đi làm lại) đưa lịch về lại `CONFIRMED` thành công; hoặc gọi `PATCH /cancel` chuyển sang `CANCELLED` và giải phóng ngay `Bay` (**Invariant #7**).
- [x] **AC6 — Receptionist 1-Hour Pre-Arrival Verification:** `PATCH /verify-arrival` cập nhật `VERIFIED` trên lịch `CONFIRMED` và loại khỏi `preArrivalQueue`.
- [x] **AC7 — Non-Destructive Rolling Scheduler:** `syncRollingHorizon(60)` điền đủ lịch 60 ngày tới mà không ghi đè các dòng `SICK_LEAVE` hay ảnh hưởng tới `resource_blocks`.
