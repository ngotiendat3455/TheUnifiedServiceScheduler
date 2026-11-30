Dưới đây là phân tích chi tiết toàn bộ đề bài **Scenario A: The Unified Service Scheduler (Đề 1)** theo góc nhìn thiết kế sản phẩm và kiến trúc hệ thống:

---

## 1. Requirement tiếng Việt (Nguyên văn & Diễn giải)

* **Tên bài toán:** Hệ thống Đặt lịch Xưởng dịch vụ Hợp nhất (*The Unified Service Scheduler*).


* **Lĩnh vực (Domain):** **Ownership** — Giai đoạn hậu mãi, bảo dưỡng và sửa chữa sau khi khách hàng đã sở hữu xe.


* **Mục tiêu tổng quát:** Xây dựng ứng dụng đặt lịch hẹn dịch vụ nhằm thay thế các quy trình xếp lịch thủ công (sổ giấy, bảng trắng, file Excel rời rạc tại đại lý).


* **3 Yêu cầu cốt lõi (Core Requirements):**
1. **Đặt lịch có ràng buộc tài nguyên (*Resource Constrained Booking*):** Cho phép người dùng gửi yêu cầu đặt lịch dịch vụ cho một **chiếc xe cụ thể**, một **loại dịch vụ**, tại một **đại lý** vào một **thời điểm mong muốn**.


2. **Kiểm tra khả dụng theo thời gian thực (*Real-Time Availability Check*):** Trước khi xác nhận đặt lịch, hệ thống phải kiểm tra đồng thời sự sẵn sàng của cả **Khoang sửa chữa (`ServiceBay`)** lẫn **Kỹ thuật viên có đủ chuyên môn (`Qualified Technician`)** trong **suốt toàn bộ thời lượng dịch vụ**.


3. **Lưu trữ bản ghi lịch hẹn xác nhận (*Confirmed Appointment Record*):** Khi kiểm tra thành công, tạo một bản ghi **`Appointment` bền vững (persistent)** liên kết chặt chẽ 4 thực thể: **Khách hàng (`Customer`) + Xe (`Vehicle`) + Kỹ thuật viên (`Technician`) + Khoang sửa chữa (`ServiceBay`)**.





---

## 2. Kịch bản hoạt động thực tế (Scenario)

### Vấn đề trước khi có hệ thống

Tại xưởng dịch vụ ô tô, năng lực phục vụ bị giới hạn bởi tài nguyên vật lý hữu hạn. Nếu xếp lịch thủ công, đại lý rất dễ gặp 2 lỗi nghiêm trọng:

* **Overbooking (Nhận quá tải):** Nhận 5 xe đến lúc 09:00 sáng nhưng xưởng chỉ có 3 cầu nâng (`ServiceBay`), khiến khách phải chờ đợi.
* **Skill Mismatch (Lệch chuyên môn):** Nhận đặt lịch sửa hệ thống điện xe Hybrid/EV nhưng kỹ thuật viên duy nhất có chứng chỉ điện cao áp hôm đó đã kín lịch hoặc nghỉ phép.

### Luồng hoạt động chuẩn (Happy Path)

1. **Khởi tạo yêu cầu:** Người dùng chọn chi nhánh đại lý (ví dụ: *Chi nhánh Quận 7*), chọn xe của khách (ví dụ: *VIN `1HGCM...` — Honda CR-V*), chọn hạng mục dịch vụ (ví dụ: *Bảo dưỡng cấp 40.000 km* — cấu hình hệ thống quy định dịch vụ này mất **120 phút** và yêu cầu kỹ năng `GENERAL_MAINTENANCE`), và chọn giờ bắt đầu mong muốn (ví dụ: **09:00 ngày 05/12/2026**).


2. **Tính toán khung thời gian:** Hệ thống xác định khoảng thời gian chiếm dụng tài nguyên là `[09:00 – 11:00]`.
3. **Truy vấn & Khớp tài nguyên thời gian thực:** Hệ thống quét toàn bộ tài nguyên của *Chi nhánh Quận 7* trong khung `[09:00 – 11:00]`:


* Lọc ra các `ServiceBay` đang mở và không có lịch hẹn nào giao thoa với `[09:00 – 11:00]`.
* Lọc ra các `Technician` đang trong ca làm việc, sở hữu chứng chỉ `GENERAL_MAINTENANCE`, và không có lịch hẹn nào giao thoa với `[09:00 – 11:00]`.


4. **Cấp phát & Chốt lịch:** Nếu tìm thấy ít nhất 1 khoang và 1 kỹ thuật viên hợp lệ, hệ thống khóa đồng thời cặp tài nguyên này (ví dụ: `Bay #2` và `Technician Trần Văn B`) và lưu bản ghi `Appointment` vào cơ sở dữ liệu với trạng thái `CONFIRMED`.



### Các kịch bản ngoại lệ (Edge Cases)

* **Rảnh nửa chừng:** Kỹ thuật viên rảnh từ `09:00 – 10:00` nhưng đã có lịch lúc `10:00 – 11:00`. Vì dịch vụ cần trọn vẹn 2 tiếng, hệ thống **phải từ chối** kỹ thuật viên này.


* **Tranh chấp đồng thời (Race Condition):** Hai khách hàng cùng bấm xác nhận slot `09:00 – 11:00` tại cùng một thời điểm khi xưởng chỉ còn đúng 1 cầu nâng trống. Hệ thống chỉ cho phép 1 giao dịch thành công và trả lỗi xung đột (`409 Conflict`) cho giao dịch còn lại.

---

## 3. Khách hàng & Đối tượng sử dụng (Who is the Customer?)

Bài toán này mang mô hình **B2B2C** đặc trưng của nền tảng SaaS ngành ô tô:

* **Khách hàng mua phần mềm (B2B Clients):** Các **Đại lý ô tô (Car Dealerships)**, xưởng dịch vụ ủy quyền (Service Centers) và các tập đoàn bán lẻ ô tô (Automotive Retail Groups). Mục tiêu của họ là tối ưu hóa tỷ lệ lấp đầy cầu nâng, năng suất giờ công của thợ và tránh thất thoát khách do xếp nhầm lịch.
* **Người dùng trực tiếp hệ thống (End-Users / Personas):**
1. **Chủ xe (Vehicle Owner):** Khách hàng cá nhân hoặc doanh nghiệp đặt lịch bảo dưỡng trực tuyến cho xe của mình qua website/cổng dịch vụ của đại lý.


2. **Cố vấn dịch vụ / Lễ tân xưởng (Service Advisor):** Nhân viên đại lý tiếp nhận yêu cầu qua điện thoại hoặc tại quầy và thao tác đặt lịch hộ khách.
3. **Quản lý xưởng (Workshop Controller):** Người theo dõi lịch phân bổ kỹ thuật viên và khoang sửa chữa trong ngày.



---

## 4. Những gì cần Build

Đề bài yêu cầu nộp **3 sản phẩm (Deliverables)**, trong đó phần code bạn chỉ cần xây dựng hoàn chỉnh **1 tầng (Backend HOẶC Frontend)** và mock tầng còn lại:

### A. Tài liệu Thiết kế Hệ thống (System Design Document — Bắt buộc)

* Sơ đồ kiến trúc tổng quan (Architecture Diagram) và vai trò từng thành phần.


* Luồng dữ liệu chi tiết (Data Flow) cho thao tác kiểm tra lịch trống và chốt lịch.


* Danh sách công nghệ lựa chọn kèm lý do kỹ thuật (*Justifications*).


* Chiến lược giám sát hệ thống (*Observability*: Structured Logging, Metrics, Distributed Tracing).


* **Mục giả định nghiệp vụ (*Assumptions*):** Ghi rõ các quy tắc bạn tự định nghĩa cho những phần đề bài để mở (ví dụ: giờ làm việc của xưởng 08:00–17:00, thời gian dọn khoang đệm 15 phút giữa hai ca, chiến lược ưu tiên chọn thợ ít việc nhất khi có nhiều thợ cùng rảnh).


* Mục riêng mô tả cách bạn dùng GenAI trong giai đoạn thiết kế.



### B. Phần mềm thực thi (Chọn 1 trong 2 hướng)

| Hướng triển khai | Các thành phần cần xây dựng | Cách Mock tầng còn lại |
| --- | --- | --- |
| **Hướng 1: Tập trung Backend** *(Khuyên chọn cho vị trí Senior SWE)* | • **Database Schema (PostgreSQL):** Các bảng `Dealership`, `Customer`, `Vehicle`, `ServiceType` (có `duration_minutes`, `required_skill`), `Technician` (có danh sách `skills`), `ServiceBay`, và `Appointment`.<br>

<br>• **RESTful APIs:** API tra cứu slot trống (`GET /availability`), API đặt lịch (`POST /appointments`), API xem/hủy lịch (`GET`, `PATCH /appointments/:id`), và các API danh mục.<br>

<br>• **Concurrency Control:** Cơ chế transaction / locking chống đặt trùng giờ.<br>

<br>• **Seed Data & Test Suite:** Dữ liệu mẫu thực tế + Unit tests & Integration/Concurrency tests. | • File tài liệu hợp đồng **OpenAPI / Swagger** (`openapi.yaml`).<br>

<br>• Bộ script **cURL** hoặc test harness mô phỏng các kịch bản đặt lịch thành công, thiếu kỹ năng, và tranh chấp đồng thời.

 |
| **Hướng 2: Tập trung Frontend** | • **Ứng dụng Web (React / Next.js + TypeScript):** Giao diện luồng đặt lịch trực quan (chọn đại lý & xe -> chọn dịch vụ -> chọn ngày & khung giờ khả dụng theo thời gian thực -> màn hình xác nhận kèm thông tin Khoang & Thợ được gán).<br>

<br>• **Xử lý trạng thái UX:** Loading, báo lỗi rõ ràng khi hết khoang/thợ, xem danh sách lịch đã đặt.<br>

<br>• **Test Suite:** Component tests & E2E tests (Vitest / Playwright). | • Giả lập API bằng **MSW (Mock Service Worker)** hoặc **JSON Server** cục bộ có chứa sẵn logic kiểm tra trùng khung giờ và giả lập độ trễ mạng.

 |

### C. Tài liệu & Video bàn giao (Bắt buộc)

* **Git Repository:** Kèm `README.md` hướng dẫn build/run/test và mục **AI Collaboration Narrative** (cách bạn điều phối AI, kiểm chứng và sửa lỗi code do AI sinh ra).


* **Video thuyết trình (5–10 phút):** Giới thiệu bản thân, đi qua thiết kế hệ thống, demo ứng dụng chạy thực tế, chia sẻ câu chuyện phối hợp với AI (1–2 phút) và các khó khăn/bài học rút ra.



---

## 5. What Must Be True (Các bất biến & Tiêu chí nghiệm thu)

Để hệ thống đạt chuẩn production và vượt qua mọi test case đánh giá, **7 điều kiện bất biến (invariants)** sau đây bắt buộc phải luôn đúng trong mọi tình huống:

1. **Không đặt trùng khoang sửa chữa (*No ServiceBay Double-Booking*):** Tại bất kỳ thời điểm $t$ nào, một `ServiceBay` chỉ được gắn với tối đa **1** `Appointment` đang có hiệu lực (`CONFIRMED` hoặc `IN_PROGRESS`).
2. **Không đặt trùng kỹ thuật viên (*No Technician Double-Booking*):** Tại bất kỳ thời điểm $t$ nào, một `Technician` chỉ được phân công tối đa **1** `Appointment` đang có hiệu lực.
3. **Phủ kín toàn bộ thời lượng dịch vụ (*Full Duration Continuity*):** Cả `ServiceBay` và `Technician` được chọn phải rảnh **liên tục** trong toàn bộ khoảng `[start_time, start_time + service_duration)` và khoảng thời gian này phải nằm trọn trong giờ hoạt động của đại lý/ca làm việc của thợ.


4. **Đúng năng lực chuyên môn (*Qualification Match*):** `Technician` được gán bắt buộc phải sở hữu kỹ năng/chứng chỉ mà `ServiceType` yêu cầu.


5. **Tính toàn vẹn liên kết 4 thực thể (*4-Way Relational Integrity*):** Mọi bản ghi `Appointment` được tạo thành công phải liên kết hợp lệ đồng thời 4 đối tượng: `Customer`, `Vehicle` (thuộc về khách hàng đó), `Technician` (thuộc đại lý đó), và `ServiceBay` (thuộc đại lý đó).


6. **An toàn trước truy cập đồng thời (*Concurrency Atomicity*):** Nếu có $N$ yêu cầu cùng đặt một tài nguyên cuối cùng tại cùng thời điểm, hệ thống phải đảm bảo tính nguyên tử (ACID transaction / database locking) sao cho chỉ **1** yêu cầu thành công và $N - 1$ yêu cầu còn lại bị từ chối nhất quán mà không làm hỏng dữ liệu.
7. **Giải phóng tài nguyên khi hủy (*Resource Release on Cancellation*):** Khi một `Appointment` chuyển sang trạng thái `CANCELLED`, cả `ServiceBay` và `Technician` của lịch hẹn đó phải lập tức khả dụng trở lại cho các yêu cầu đặt lịch mới trong cùng khung giờ.