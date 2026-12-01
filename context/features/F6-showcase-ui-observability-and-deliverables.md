# Feature Spec F6: Thin Next.js Showcase UI (Design Thinking & Wireframes), Observability & Final Deliverables

* **Feature ID:** `F6`
* **Trạng thái:** `DONE` (Đã hoàn thiện Next.js Showcase UI `/` & `/dashboard`, Observability, `openapi.yaml`, `demo-harness`, `system-design.md` & `README.md`)
* **Phụ thuộc:** `F1` $\rightarrow$ `F5`, [coding-standard.md](file:///d:/AssignmentKeyloop/context/coding-standard.md), [requirement.md](file:///d:/AssignmentKeyloop/requirement.md)
* **Mục tiêu cốt lõi:** Xây dựng lớp giao diện trình diễn tinh gọn nhưng có chiều sâu nghiệp vụ bằng **Next.js App Router + Tailwind CSS v4** xoay quanh đúng **2 màn hình vận hành cốt lõi** (`/` cho Chủ xe và `/dashboard` cho Lễ tân & Quản lý), kết hợp **Observability (`nestjs-pino` + Metrics)**, xuất **`openapi.yaml`** và đóng gói trọn bộ bàn giao khởi chạy dưới 15 phút.

---

## Phần 1: Design Thinking Cho Màn Hình 1 (`/` — Unified Customer Booking Portal)

### 1.1. 5 Bước Design Thinking (Góc nhìn Chủ xe — Anh Minh)
1. **Empathize (Thấu cảm):**
   * *Khi anh Minh đã biết rõ nhu cầu* (bảo dưỡng mốc 40.000 km vào sáng Thứ 7): anh muốn bấm chọn nhanh trong 15 giây trên lưới giờ trực quan.
   * *Khi anh Minh mơ hồ về kỹ thuật* (xe nổi đèn cá vàng, phanh kêu két két): anh cần Chat với AI để được chẩn đoán gói dịch vụ, nhưng **sợ AI hiểu sai xe, bịa thông tin hoặc tự động đặt lịch khi anh chưa gật đầu**.
   * *Sau khi đặt xong:* anh muốn thấy ngay phiếu hẹn của mình (mã lịch, khoang số mấy, thợ nào làm) ngay trên cùng màn hình mà không phải tìm kiếm phức tạp.
2. **Define (Bài toán UX cần giải):**
   * Kết hợp hài hòa **2 kênh đặt lịch (AI Chat & Chọn giờ truyền thống)** dùng chung ngữ cảnh **Xe của khách**, hiển thị rõ **bằng chứng trích dẫn (`SG-xx`) + Thẻ chờ xác nhận (`Confirmation Gate`)** trong khung Chat, và phản hồi tức thì ở cột **Lịch hẹn của tôi** ngay kế bên.
3. **Ideate (Giải pháp bố cục `2-Column Split Workspace`):**
   * **Thanh Top Bar chung:** Chuyển đổi nhanh 3 Persona Demo bằng 1-click (*Anh Minh* | *Chị Lan* | *Anh Hùng*) phục vụ quay Video Demo liền mạch + nút chuyển qua `/dashboard` khi đăng nhập vai trò nhân sự xưởng.
   * **Cột Trái (65% — Không gian Đặt lịch):** Trên cùng là dải chọn **Xe của tôi** (*Honda CR-V `ICE`* | *VinFast VF8 `EV`*), bên dưới là thanh chuyển mượt giữa **Tab 1: Chat với Trợ lý AI** và **Tab 2: Chọn Khung Giờ Truyền Thống**.
   * **Cột Phải (35% — Lịch hẹn của tôi theo thời gian thực):** Vừa chốt lịch ở cột trái là thẻ `CONFIRMED` nhảy ngay sang cột phải kèm nút `Hủy lịch`.

### 1.2. Wireframe Chi Tiết Màn Hình 1 (`/`)

```text
+------------------------------------------------------------------------------------------------------+
| [KEYLOOP SCHEDULER]   [ Cổng Đặt Lịch (/) ]  [ Vận Hành Xưởng (/dashboard) 🔒 ]                      |
|                       Demo Switch: [● Chủ xe: Anh Minh] [ Lễ tân: Chị Lan ] [ Quản lý: Anh Hùng ]    |
+------------------------------------------------------------------------------------------------------+
| CHỌN XE CỦA BẠN:  [● 🚗 Honda CR-V • 51K-888.99 (ICE • 39.800km)]  [ ⚡ VinFast VF8 (EV) ]  [+ Xe mới]|
+-------------------------------------------------------------------+----------------------------------+
| KHU VỰC ĐẶT LỊCH HỢP NHẤT (65%)                                   | LỊCH HẸN CỦA TÔI (35%)           |
| +---------------------------------------------------------------+ | +------------------------------+ |
| | [ ● 💬 Đặt lịch cùng Trợ lý AI ] [ 📅 Chọn giờ truyền thống ] | | | #KLP-20261205-A1B2           | |
| +---------------------------------------------------------------+ | | [● CONFIRMED] [⏳ Chờ gọi 1h]| |
| | Gợi ý nhanh: [Bảo dưỡng 4 vạn T7 này] [Phanh kêu] [Lỗi pin EV]| | | 🚗 Honda CR-V (51K-888.99)   | |
| |---------------------------------------------------------------| | | 🛠 Bảo dưỡng cấp lớn (120p)  | |
| | 👤 Anh Minh:                                           10:01  | | | 📍 Quận 7 • 05/12 • 09:00-11:00|
| | "Xe CR-V của anh đi gần 4 vạn, sáng T7 tuần này Q7 rảnh ko?"  | | | 🏗 Cầu nâng: Bay #1          | |
| |                                                               | | | 👨‍🔧 Kỹ thuật viên: Trần V. Bình|
| | 🤖 Trợ lý Dịch vụ AI:                                  10:01  | | |                              | |
| | [📖 Nguồn: SG-02 • Quy chuẩn Bảo dưỡng 40k/80k km]            | | | [ ✕ Hủy lịch hẹn ]           | |
| | "Với mốc 40.000 km trên Honda CR-V, xưởng khuyến nghị gói     | | +------------------------------+ |
| |  Bảo dưỡng cấp lớn (120 phút). Quận 7 còn trống 09:00–11:00." | |                                  |
| |  +---------------------------------------------------------+  | | +------------------------------+ |
| |  | 📋 ĐỀ XUẤT CHỜ XÁC NHẬN (Chưa khóa chỗ)                 |  | | | #KLP-20261206-EV99           | |
| |  | • Gói: MAINT_MAJOR_40K (120 phút • GENERAL_MAINTENANCE) |  | | | [⚠️ ĐANG ĐIỀU PHỐI LẠI THỢ]  | |
| |  | • Chi nhánh Quận 7 • Thứ Bảy 05/12/2026 • 09:00 – 11:00 |  | | | ⚡ VinFast VF8 • Pin Cao Áp   | |
| |  | [ ✓ Xác nhận chốt 09:00 ]    [ Xem khung giờ khác ]     |  | | | 📍 Quận 7 • 06/12 • 09:00-12:00|
| |  +---------------------------------------------------------+  | | | (Xưởng đang sắp xếp thợ EV)  | |
| |  ▸ Xem Agent Trace (2 bước: searchServiceGuides -> checkSlot) | | +------------------------------+ |
| |---------------------------------------------------------------| |                                  |
| | [ Nhập tin nhắn... VD: "OK chốt giúp anh lúc 9h nhé" ] [Gửi ➤]| |                                  |
| +---------------------------------------------------------------+ +----------------------------------+
```

#### Khi khách chuyển sang Tab 2 (`📅 Chọn giờ truyền thống`) ở Cột Trái:
```text
+-------------------------------------------------------------------+
| [ 💬 Đặt lịch cùng Trợ lý AI ] [ ● 📅 Chọn giờ truyền thống ]     |
+-------------------------------------------------------------------+
| 1. CHI NHÁNH: [● Quận 7 (08:00–17:00)]  [ Quận 1 (08:00–17:00) ]  |
|                                                                   |
| 2. GÓI DỊCH VỤ (Đang lọc theo xe Honda CR-V • Động cơ ICE):       |
|   [ Chẩn đoán lỗi (45p) ]       [ Bảo dưỡng nhỏ 10k (60p) ]       |
|   [● Bảo dưỡng lớn 40k (120p)]  [ Phanh - Gầm (90p) ]             |
|   [ Điều hòa (90p) ]            [🚫 Điện cao áp EV (Chỉ Hybrid/EV)]|
|                                                                   |
| 3. NGÀY & KHUNG GIỜ KHẢ DỤNG:  [ 2026-12-05 (Thứ Bảy) 📅 ]        |
|   [ 08:00 ]    [ 08:30 ]    [● 09:00 ]   [ 09:30 ]    [ 10:00 ]   |
|   2 bay•3 thợ  2 bay•3 thợ  3 bay•3 thợ  2 bay•2 thợ  1 bay•2 thợ |
|   [ 13:00 ]    [ 13:30 ]    [🚫 15:30 (Vượt giờ đóng cửa 17:00)]  |
|                                                                   |
| 4. GHI CHÚ & XÁC NHẬN:                                            |
|   Khung giờ chiếm dụng: 09:00 – 11:00 (120 phút liên tục)         |
|   [              ✓ XÁC NHẬN ĐẶT LỊCH NGAY                       ] |
+-------------------------------------------------------------------+
```

---

## Phần 2: Design Thinking Cho Màn Hình 2 (`/dashboard` — Live Workshop Operations Board)

### 2.1. 5 Bước Design Thinking (Góc nhìn Lễ tân Chị Lan & Quản lý Anh Hùng)
1. **Empathize (Thấu cảm):**
   * **Chị Lan (`SERVICE_ADVISOR`):** Áp lực điện thoại và khách chờ tại quầy cao. Chị cần nhìn vào góc phải thấy ngay **ai sắp đến trong 60 phút tới chưa xác nhận (`UNVERIFIED`)** để gọi 30 giây rồi bấm `Khách đến` hoặc `Khách hủy (Nhả khoang)`.
   * **Anh Hùng (`WORKSHOP_MANAGER`):** Cần nhìn bức tranh tổng thể **Khoang (`Table 1`) + Thợ (`Table 2`) + Lịch hẹn (`Table 3`) + Block Time (`Table 4`)** trên cùng trục giờ `08:00–17:00`. Khi thợ nghỉ ốm hoặc cầu nâng hỏng 2 tiếng, anh cần thấy rõ khối lịch bị ảnh hưởng chuyển sang **màu Cam (`AWAITING_REASSIGNMENT`)** và mở hộp chọn người/khoang thay thế có lọc sẵn chứng chỉ nghề.
2. **Define (Bài toán UX cần giải):**
   * Hiển thị mật độ thông tin vận hành cao mà vẫn phân tách thị giác tức thì bằng mã màu ngữ nghĩa:
     * **Xanh lá (`CONFIRMED`):** Đủ Khoang + Thợ hợp lệ, sẵn sàng.
     * **Vàng cam viền cảnh báo (`AWAITING_REASSIGNMENT`):** Thiếu Thợ hoặc vướng Block Time, cần Manager gán lại thủ công (không cho bấm nhận xe `IN_PROGRESS`!).
     * **Xanh dương (`IN_PROGRESS`):** Xe đang nằm trên cầu nâng.
     * **Xám gạch chéo (`Block Time` — `resource_blocks`):** Khóa bảo trì cầu nâng hoặc thợ bận theo khung giờ.
3. **Ideate (Giải pháp bố cục `Operations Command Center`):**
   * **Hàng trên:** Bộ chọn Chi nhánh/Ngày + 4 thẻ KPI tổng hợp + Nút tác vụ nhanh (`+ Tạo Block Time`, `+ Đặt hộ Walk-in`, `Đồng bộ 60 ngày`).
   * **Khối Trái (70% — Bảng Dual-Track Gantt Timeline `08:00–17:00`):** Chia 2 tầng rõ rệt (*Tầng Khoang Sửa Chữa* và *Tầng Kỹ Thuật Viên*).
   * **Khối Phải (30% — Thanh Hàng Đợi Tác Nghiệp):** Đặt 2 hộp hành động khẩn cấp nhất lên đầu: **(1) Cần Điều Phối Lại (`AWAITING_REASSIGNMENT`)** và **(2) Nhắc Gọi Trước 1 Giờ (`Pre-Arrival Queue`)**.

### 2.2. Wireframe Chi Tiết Màn Hình 2 (`/dashboard`)

```text
+------------------------------------------------------------------------------------------------------+
| [KEYLOOP SCHEDULER]   Chi nhánh Quận 7 (HCM_Q7)  |  Ngày: [◀ 04/12] [📅 05/12/2026] [06/12 ▶]        |
|                       [+ 🔧 Tạo Block Time]  [+ 🚗 Đặt lịch Walk-in]  [↻ Đồng bộ 60 ngày (Manager)]  |
+------------------------+------------------------+-------------------------+--------------------------+
| LỊCH HIỆU LỰC HÔM NAY  | CẦN GỌI TRƯỚC 1 GIỜ   | CHỜ ĐIỀU PHỐI LẠI       | CÔNG SUẤT CẦU NÂNG       |
|        06 ca           |   02 ca (UNVERIFIED)   | ⚠️ 01 ca (ACTION REQ!)  |          64%             |
+------------------------+------------------------+-------------------------+--------------------------+
| TIMELINE VẬN HÀNH XƯỞNG (08:00 ────────────────────────► 17:00) (70%)     | HÀNG ĐỢI TÁC NGHIỆP (30%)|
| Giờ    | 08:00   09:00   10:00   11:00   12:00   13:00   14:00   15:00    | +----------------------+ |
|--------+------------------------------------------------------------------| | ⚠️ CHỜ ĐIỀU PHỐI (1) | |
| 🏗 KHOANG SỬA CHỮA (Table 1 + Table 4 Block Time)                         | |----------------------| |
| Bay #1 |         [🟢 KLP-001 • CR-V • Bình ✓]   [▨▨ BẢO TRÌ 13:30-15:30 ×]| | #KLP-005 (14:00-15:00| |
| [OPEN] |                                         [⚠️ KLP-005 ĐÈ BLOCK!]   | | Lý do: Vướng bảo trì | |
|--------+------------------------------------------------------------------| | cầu nâng Bay #1      | |
| Bay #2 |         [🔵 KLP-003 • Đang sửa...]                               | | Gói: MAINT_MINOR_10K | |
| [OPEN] |                                                                  | | [ Điều phối ngay ▸ ] | |
|--------+------------------------------------------------------------------| +----------------------+ |
| Bay #3 |                         [🟢 KLP-004 • VF8 • Tuấn ⏳]             |                          |
| [OPEN] |                                                                  | +----------------------+ |
|========+==================================================================| | 📞 GỌI TRƯỚC 1H (2)  | |
| 👨‍🔧 KỸ THUẬT VIÊN & CHỨNG CHỈ (Table 2 + Table 4 Block Time)              | |----------------------| |
| T.Bình |         [🟢 KLP-001 (09:00-11:00)]                               | | 09:30 • #KLP-008     | |
| [MAINT]| [Báo ốm]                                                         | | Lê Thu Hà•0912345678 | |
|--------+------------------------------------------------------------------| | Honda Civic • Bay #2 | |
| L.Nam  | [▨ Việc riêng 8-9h]                    [🟢 KLP-005 (14:00-15:00)]| | [✓ Khách đến] [✕ Hủy]| |
| [M|BRK]| [Báo ốm]                                                         | |----------------------| |
|--------+------------------------------------------------------------------| | 10:00 • #KLP-004     | |
| P.Khánh| [🔴 ĐANG NGHỈ ỐM (SICK_LEAVE) — Không nhận lịch mới hôm nay     ]| | Anh Minh•0909123456  | |
| [DIAG] | [Mở lại ca]                                                      | | VinFast VF8 • Bay #3 | |
|--------+------------------------------------------------------------------| | [✓ Khách đến] [✕ Hủy]| |
| M.Tuấn |                         [🟢 KLP-004 • EV Pin Cao Áp (10:00-13:00)| +----------------------+ |
| [⚡EV] | [Báo ốm]                                                         |                          |
+--------+------------------------------------------------------------------+--------------------------+
```

### 2.3. Wireframe 2 Hộp Thoại Tác Nghiệp Quan Trọng Trên `/dashboard`

#### Modal A: Điều Phối Thủ Công Lịch `AWAITING_REASSIGNMENT` (`ReassignmentModal.tsx`)
```text
+-----------------------------------------------------------------------+
| ⚠️ ĐIỀU PHỐI LẠI TÀI NGUYÊN — Lịch hẹn #KLP-EV99                      |
+-----------------------------------------------------------------------+
| Khách hàng: Anh Minh (0909.123.456) • Xe: VinFast VF8 (EV)            |
| Dịch vụ: Kiểm tra Pin cao áp EV (180 phút) • Khung: 09:00 – 12:00     |
| Yêu cầu bắt buộc: Khoang trống + Chứng chỉ [⚡ EV_HIGH_VOLTAGE]       |
| Sự cố hiện tại: Kỹ thuật viên Nguyễn Minh Tuấn đang [SICK_LEAVE]      |
|-----------------------------------------------------------------------|
| 1. Khoang sửa chữa (Đang giữ khóa): [ ● Bay #2 (Hợp lệ - Đang trống) ]|
| 2. Chọn Kỹ thuật viên thay thế (Đã lọc tự động theo chứng chỉ & giờ): |
|    +---------------------------------------------------------------+  |
|    | ⚠️ 0 kỹ thuật viên thỏa điều kiện EV_HIGH_VOLTAGE rảnh hôm nay|  |
|    | (Bình, Nam, Khánh bị ẩn/khóa do thiếu chứng chỉ EV_HIGH_VOLT) |  |
|    +---------------------------------------------------------------+  |
| 💡 Gợi ý xử lý khi không có người thay trong ngày:                    |
| [ 📅 Dời sang ngày/giờ khác (Reschedule) ]   [ ✕ Khách hủy lịch ]     |
+-----------------------------------------------------------------------+
*(Nếu có thợ hợp lệ như ca Phanh: Dropdown hiện "Lê Hoàng Nam [BRAKE_CHASSIS • Đang rảnh]" kèm nút xanh [✓ Xác nhận gán -> Về lại CONFIRMED])*
```

#### Modal B: Tạo Khoảng Thời Gian Bận / Bảo Trì Theo Giờ (`CreateBlockTimeModal.tsx`)
```text
+-----------------------------------------------------------------------+
| 🔧 TẠO KHOẢNG THỜI GIAN BẬN / BẢO TRÌ (BLOCK TIME)                    |
+-----------------------------------------------------------------------+
| Loại đối tượng khóa:  (●) Khoang sửa chữa     ( ) Kỹ thuật viên       |
| Chọn Khoang:          [ Bay #1 - Cầu nâng tiêu chuẩn            ▼ ]   |
| Loại khóa:            [ MAINTENANCE - Bảo trì thiết bị          ▼ ]   |
| Khung giờ khóa:       Ngày [2026-12-05]  Từ [13:30]  Đến [15:30]      |
| Lý do hiển thị:       [ Bảo trì định kỳ van thủy lực cầu nâng #1  ]   |
| ℹ️ Lưu ý: Nếu khung 13:30–15:30 đang có lịch CONFIRMED, lịch đó sẽ    |
|    chuyển sang AWAITING_REASSIGNMENT để bạn chuyển sang khoang khác.  |
|                                       [ Hủy ]  [ ✓ Tạo Block Time ]   |
+-----------------------------------------------------------------------+
```

---

## Phần 3: Kiến Trúc Component Next.js & Ma Trận Trạng Thái UX

### 3.1. Tổ Chức Cây Thư Mục (`frontend/src/` — Tuân thủ `coding-standard.md`)

```text
frontend/src/
├── app/
│   ├── globals.css                                 # Tailwind CSS v4 (@import "tailwindcss"; @theme {...})
│   ├── layout.tsx                                  # Root layout + GlobalPersonaTopBar (Server Component)
│   ├── page.tsx                                    # Màn hình 1: Unified Customer Booking Portal (/)
│   ├── dashboard/
│   │   └── page.tsx                                # Màn hình 2: Live Workshop Operations Board (/dashboard)
│   └── api/chat/route.ts                           # Proxy/Forward cookie tới NestJS Chat API
├── components/
│   ├── layout/
│   │   ├── GlobalPersonaTopBar.tsx                 # 1-Click Persona Switch + Auth Modal
│   │   └── VehicleSelectorStrip.tsx                # Chọn xe đang thao tác + Modal thêm xe
│   ├── booking/
│   │   ├── BookingModeTabs.tsx                     # Chuyển đổi giữa AI Chat và Chọn giờ truyền thống
│   │   ├── BookingChatPanel.tsx                    # Khung hội thoại AI + khôi phục phiên khi F5
│   │   ├── ProposalGroundingCard.tsx               # Thẻ đề xuất chờ khách bấm xác nhận (Confirmation Gate)
│   │   ├── TraditionalBookingWizard.tsx            # Chọn Đại lý -> Gói -> Ngày -> Lưới giờ trống
│   │   └── MyAppointmentsSidebar.tsx               # Danh sách lịch hẹn của khách + nút Hủy
│   └── dashboard/
│       ├── OperationsKpiStrip.tsx                  # 4 thẻ chỉ số vận hành đầu ngày
│       ├── WorkshopGanttTimeline.tsx               # Trục thời gian 08:00–17:00 cho Khoang & Thợ
│       ├── PreArrivalQueuePanel.tsx                # Danh sách Lễ tân gọi trước 1h (Verify / Cancel)
│       ├── AwaitingReassignmentPanel.tsx           # Danh sách sự cố + Modal gán lại / Reschedule
│       └── CreateBlockTimeModal.tsx                # Modal tạo Block Time cho Khoang hoặc Thợ
├── actions/
│   ├── auth.ts                                     # Login, Register, Demo Switch, Logout
│   ├── appointments.ts                             # Create, Cancel, VerifyArrival, UpdateStatus
│   └── operations.ts                               # Create/Delete BlockTime, MarkSickLeave, Reassign, Reschedule
└── types/
    └── scheduler.ts                                # Strict TypeScript interfaces (Zero `any`)
```

### 3.2. Ma Trận Xử Lý Trạng Thái UX (Đảm bảo Clarity over Polish)

| Tình huống tương tác | Phản hồi trực quan trên UI |
| :--- | :--- |
| **Chọn xe `EV` ở Màn hình 1** | Các gói chỉ dành cho `ICE` (như *Thay dầu máy 10k*) tự động gắn nhãn `Không tương thích động cơ EV` và khóa nút chọn. |
| **Gặp `409 Conflict` vừa hết chỗ lúc bấm Chốt** | Hiển thị hộp thông báo màu Cam giải thích rõ (`Hết cầu nâng trống` hoặc `Kỹ thuật viên EV vừa kín lịch`) và tự động tải lại danh sách giờ trống mới nhất. |
| **Bấm F5 tải lại trang khi đang Chat dở** | `BookingChatPanel` đọc `GET /chat/sessions/active`, vẽ lại toàn bộ tin nhắn cũ, huy hiệu trích dẫn `[SG-xx]` và thẻ `ProposalGroundingCard` đang chờ chốt. |
| **Bấm chuyển sang Lễ tân / Quản lý trên Top Bar** | Đổi `HttpOnly Cookie` tức thì và mở quyền truy cập `/dashboard` đúng chi nhánh `HCM_Q7`. *(Lễ tân thấy nút gọi xác nhận & tạo Block Time; chỉ Quản lý mới thấy nút `Báo nghỉ ốm` và `Xác nhận Re-assign`).* |
| **Lịch đang `AWAITING_REASSIGNMENT`** | Khối lịch mang viền đứt màu Cam, nút `Đưa xe vào khoang (IN_PROGRESS)` bị khóa kèm tooltip *"Cần điều phối đủ Khoang & Kỹ thuật viên hợp lệ trước khi nhận xe"*. |

---

## Phần 4: Observability, OpenAPI Export & Gói Bàn Giao (`F6.3`)

1. **Observability (`nestjs-pino` + Metrics):**
   * Structured JSON logs gắn `x-correlation-id` xuyên suốt HTTP $\rightarrow$ Bedrock Agent $\rightarrow$ PostgreSQL Transaction; ẩn tuyệt đối `cookie`, `authorization`, `password`.
   * Endpoint `GET /api/v1/metrics` xuất bộ đếm `booking_attempts_total` (`web` / `ai_chat`, `confirmed` / `conflict_409`), thời gian giữ khóa `booking_tx_duration_ms` và token telemetry của AI.
2. **OpenAPI & Concurrency Test Harness:**
   * Lệnh `npm run openapi:export` tự động sinh file chuẩn **`openapi.yaml`** tại thư mục gốc.
   * Script `scripts/demo-harness.ts` (kèm `docs/curl-examples.md`) chạy kiểm chứng trực tiếp 4 kịch bản cốt lõi (gồm cả màn bắn đồng thời 20 requests tranh chấp 1 khoang cuối).
3. **Tài liệu Nộp bài (`docs/system-design.md` & `README.md`):**
   * Đầy đủ Kiến trúc, Data Flow, Justifications, FinOps Tradeoffs, Observability, Assumptions, Quick Start `< 5 phút` (`CHAT_PROVIDER_MODE=MOCK` mặc định) và **AI Collaboration Narrative**.

---

## Phần 5: Tiêu Chí Nghiệm Thu Chặng F6 (`Acceptance Criteria`)

- [x] **AC1 — Clean Tailwind v4 & Unified Customer Portal (`/`):** Cấu hình đúng `@theme` trong `globals.css` (không có `tailwind.config.*`); đặt lịch thành công qua cả AI Chat (có `Citation Pill` + `ProposalGroundingCard`) lẫn Form chọn giờ truyền thống, hiển thị ngay bên cột *Lịch hẹn của tôi*.
- [x] **AC2 — Live Operations Command Center (`/dashboard`):** Render chuẩn xác Timeline 2 tầng (Khoang & Thợ) kèm các khối `Block Time`; thực hiện mượt toàn bộ thao tác: Lễ tân xác nhận trước 1h (`VERIFIED` / `CANCELLED`), tạo/xóa `Block Time`, Quản lý báo thợ nghỉ ốm và điều phối thủ công `AWAITING_REASSIGNMENT -> CONFIRMED` (hoặc `Reschedule` khi hết thợ EV).
- [x] **AC3 — Synchronized `openapi.yaml` & Concurrency Demo Script:** `npm run openapi:export` tạo file `openapi.yaml` chuẩn xác; script `demo-harness` chạy pass cả 4 kịch bản.
- [x] **AC4 — Observability & Secret Hygiene:** Header `x-correlation-id` có mặt trên mọi response; không rò rỉ biến môi trường nhạy cảm trên `/health` hay logs.
- [x] **AC5 — Clean Machine Handover Gate:** Khởi tạo từ DB trống hoàn tất dưới 5 phút và 100% Unit + Integration + Concurrency Tests chạy xanh với `0` lỗi.
