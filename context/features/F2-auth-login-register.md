# Feature Spec F2: Phân Hệ Xác Thực & Phân Quyền (JWT sang HttpOnly Cookie ở NestJS)

* **Feature ID:** `F2`
* **Trạng thái:** `DONE` (Đã triển khai & vượt qua 100% E2E Tests `AC1`–`AC7`)
* **Phụ thuộc:** [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md), [coding-standard.md](file:///d:/AssignmentKeyloop/context/coding-standard.md), [wbs.md](file:///d:/AssignmentKeyloop/context/wbs.md)
* **Mục tiêu cốt lõi:** Xây dựng cơ chế **Login / Register + Phân quyền theo 3 Personas (`RBAC` & `Dealership Scope`)** an toàn bằng **JWT lưu trong `HttpOnly Cookie` từ NestJS**, đồng thời hỗ trợ song song `Bearer Token` cho Swagger/cURL và chế độ **1-Click Demo Switch** mà không làm phình phạm vi dự án.

---

## Phần 1: Design Thinking — Thiết Kế Auth Vừa Bảo Mật Vừa Tiện Chấm Bài

### 1. Empathize (Thấu cảm 4 đối tượng chạm vào phân hệ Auth)
1. **Chủ xe — Anh Minh (`CUSTOMER`):** Muốn đăng ký tài khoản nhanh (hoặc đăng nhập ngay), hệ thống tự nhận diện danh sách xe của anh Minh để khi mở Chat AI hoặc Form chọn giờ không phải nhập lại biển số/số khung từ đầu.
2. **Lễ tân — Chị Lan (`SERVICE_ADVISOR`):** Đăng nhập bằng tài khoản nhân viên, hệ thống tự động khóa ngữ cảnh vào đúng chi nhánh của chị (`HCM_Q7`), được phép xem Dashboard và xác nhận lịch trước 1 giờ nhưng không được sửa cấu hình khoang hay ca thợ.
3. **Quản lý xưởng — Anh Hùng (`WORKSHOP_MANAGER`):** Cần quyền cao nhất trong phạm vi chi nhánh `HCM_Q7` để đánh dấu khoang bảo trì, báo thợ nghỉ ốm và chạy điều phối lại (`Re-assign`).
4. **Giám khảo chấm bài & Người quay Demo (`Evaluator`):**
   * Khi mở giao diện Web: Muốn chuyển đổi qua lại giữa 3 vai trò *Minh $\leftrightarrow$ Lan $\leftrightarrow$ Hùng* chỉ bằng **1 cú click** để kiểm tra toàn bộ luồng trong 5 phút.
   * Khi mở **Swagger UI** hoặc chạy bộ script **`cURL` test harness** ([requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L117-L119)): Muốn truyền `Authorization: Bearer <token>` quen thuộc mà không bị vướng cấu hình Cookie của trình duyệt.

### 2. Define (Bài toán kỹ thuật cần giải quyết)
* Lưu `JWT` trong `localStorage` ở Frontend rất dễ bị tấn công **XSS** đọc trộm token; nhưng nếu **chỉ** nhận Cookie thì lại gây khó dễ cho bộ script `cURL` và `Swagger UI`.
* Ngoài ra, cần chặn 2 lỗ hổng phân quyền phổ biến:
  1. **Leo thang đặc quyền (`Privilege Escalation`):** Người dùng tự truyền `"role": "WORKSHOP_MANAGER"` lúc gọi API Đăng ký.
  2. **Truy cập chéo tài nguyên (`IDOR` & `Cross-Dealership Access`):** Khách A hủy lịch của Khách B, hoặc Quản lý Quận 1 sửa ca thợ của Quận 7.

### 3. Ideate (Giải pháp Kiến trúc Gọn & Sắc Nét)
1. **Cơ chế `JWT -> HttpOnly Cookie` tại NestJS:** NestJS ký JWT và đính trực tiếp vào header `Set-Cookie` (`HttpOnly`, `SameSite=Lax`). Trình duyệt tự động lưu và gửi kèm mà code JavaScript bên phía client không thể chạm tới.
2. **Bộ đọc kép (`Dual-Token Extractor`):** Guard của NestJS ưu tiên đọc JWT từ `HttpOnly Cookie`, nếu không có Cookie thì tự động đọc từ Header `Authorization: Bearer <token>`. Một mũi tên trúng 2 đích: **Web bảo mật tối đa bằng Cookie, còn Swagger/cURL vẫn chạy mượt 100%!**
3. **Cổng chuyển nhanh vai trò có khóa an toàn (`Demo Persona Switch`):** Mở endpoint `POST /auth/demo-login` (chỉ bật khi `ENABLE_DEMO_PERSONA_SWITCH=true` ở môi trường dev/demo) giúp đổi nhanh giữa 3 tài khoản Seed trên giao diện.

---

## Phần 2: Technical Specification — Kiến Trúc & Luồng Xử Lý

### 2.1. Thư viện & Cấu hình tại NestJS
* **Packages:** `@nestjs/jwt`, `@nestjs/passport`, `passport`, `passport-jwt`, `bcrypt`, `cookie-parser` (kèm `@types/*`).
* **Biến môi trường bắt buộc (validate bằng Zod lúc khởi động):**
  * `JWT_SECRET`: Chuỗi bí mật tối thiểu 32 ký tự.
  * `JWT_EXPIRES_IN`: Mặc định `'24h'` (đủ cho trọn vẹn ca làm việc của xưởng và phiên demo mà không cần xây dựng hệ thống Refresh Token phức tạp).
  * `AUTH_COOKIE_NAME`: Mặc định `'kss_access_token'`.
  * `FRONTEND_ORIGIN`: Mặc định `'http://localhost:3000'`.
  * `ENABLE_DEMO_PERSONA_SWITCH`: Mặc định `true` ở local/test, `false` ở production.

### 2.2. Cấu trúc JWT Payload & Cấu hình Cookie

#### A. Cấu trúc JWT Payload (`JwtPayload`)
```typescript
export interface JwtPayload {
  sub: string; // users.id (UUID)
  email: string;
  role: 'CUSTOMER' | 'SERVICE_ADVISOR' | 'WORKSHOP_MANAGER';
  dealershipId: string | null; // null với CUSTOMER, UUID chi nhánh với Staff
  iat?: number;
  exp?: number;
}
```

#### B. Cấu hình `HttpOnly Cookie` khi NestJS phản hồi
```typescript
res.cookie(AUTH_COOKIE_NAME, accessToken, {
  httpOnly: true, // Chống XSS đọc token qua document.cookie
  secure: process.env.NODE_ENV === 'production', // Cho phép HTTP trên localhost
  sameSite: 'lax', // Chống CSRF mà vẫn gửi kèm giữa localhost:3000 và localhost:3001
  path: '/',
  maxAge: 24 * 60 * 60 * 1000, // 24 giờ
});
```

### 2.3. Sơ đồ Luồng Đăng Nhập & Giao Tiếp Cookie (`Next.js` $\leftrightarrow$ `NestJS`)

```mermaid
sequenceDiagram
    actor User as Người dùng / Giám khảo
    participant Next as Next.js (Port 3000)
    participant Nest as NestJS Auth & API (Port 3001)
    participant DB as PostgreSQL (users)

    User->>Next: Nhập Email + Mật khẩu (hoặc bấm 1-Click Demo Login)
    Next->>Nest: POST /api/v1/auth/login (credentials: include)
    Nest->>DB: Tìm user theo email & kiểm tra bcrypt.compare()
    DB-->>Nest: Bản ghi User hợp lệ
    Nest->>Nest: Ký JWT (sub, role, dealershipId)
    Nest-->>Next: 200 OK + Set-Cookie: kss_access_token=...; HttpOnly; SameSite=Lax + Body { user, accessToken }
    Note over Next: Trình duyệt tự cất HttpOnly Cookie (KHÔNG lưu localStorage)

    User->>Next: Thao tác Đặt lịch / Mở Chat AI / Xem Dashboard
    Next->>Nest: Gửi Request kèm Cookie kss_access_token
    Nest->>Nest: DualJwtExtractor đọc Cookie -> JwtAuthGuard -> RolesGuard
    Nest-->>Next: Dữ liệu đã lọc đúng quyền & đúng chi nhánh (dealershipId)
```

> **Lưu ý khi dùng với Next.js App Router (Tuân thủ `coding-standard.md`):**
> * **CORS trên NestJS:** Bật `app.enableCors({ origin: config.FRONTEND_ORIGIN, credentials: true })` và đăng ký `app.use(cookieParser())`.
> * **Ở Client Components (như khung Chat AI):** Dùng `fetch(..., { credentials: 'include' })` để trình duyệt tự đính kèm Cookie.
> * **Ở Server Components:** Đọc cookie qua `await cookies()` từ `next/headers` và chuyển tiếp header `Cookie` sang NestJS khi render dữ liệu phía server.
> * **Vì sao Response Body vẫn trả kèm trường `accessToken` lúc Login?** Next.js hoàn toàn bỏ qua trường này (chỉ dùng `HttpOnly Cookie`), nhưng các bộ script `cURL` và `Swagger UI` có thể copy trực tiếp `accessToken` từ JSON response để gắn vào `Authorization: Bearer <token>` cực kỳ tiện lợi!

---

## Phần 3: Đặc Tả Chi Tiết 5 API Endpoints (`OpenAPI Contract`)

Tiền tố chung: `/api/v1/auth`

### 1. `POST /api/v1/auth/register` — Đăng ký tài khoản Chủ xe mới
* **Quyền truy cập:** `@Public()`
* **Request DTO (`RegisterDto`):**
  * `email`: Email hợp lệ, chuẩn hóa chữ thường (`trim().toLowerCase()`).
  * `password`: Tối thiểu `8` ký tự, tối đa `72` ký tự (giới hạn chuẩn của `bcrypt`).
  * `fullName`: Chuỗi `2..150` ký tự.
  * `phone`: Số điện thoại hợp lệ `9..20` ký tự.
  * *(Tùy chọn tiện lợi)* `initialVehicle`: `{ vin, licensePlate, make, model, year, powertrain, currentMileageKm }` — Nếu khách điền luôn xe lúc đăng ký, tạo cả `user` và `vehicle` trong cùng 1 Transaction để khách đặt lịch được ngay!
* **Quy tắc bảo mật bắt buộc:**
  * **KHÔNG** nhận trường `role` hay `dealershipId` từ client. Luôn gán cứng `role = 'CUSTOMER'` và `dealershipId = null`.
  * Băm mật khẩu bằng `bcrypt.hash(password, 10)`.
* **Responses:**
  * `201 Created`: Set `HttpOnly Cookie` + trả `{ user: UserProfileDto, accessToken: string }`.
  * `409 Conflict`: Email hoặc VIN/biển số xe đã tồn tại (`EMAIL_ALREADY_EXISTS` / `VEHICLE_ALREADY_EXISTS`).
  * `400 Bad Request`: Dữ liệu đầu vào không hợp lệ.

### 2. `POST /api/v1/auth/login` — Đăng nhập chuẩn
* **Quyền truy cập:** `@Public()`
* **Request DTO (`LoginDto`):** `{ email: string, password: string }`.
* **Quy tắc bảo mật:**
  * Nếu không tìm thấy `email` hoặc sai mật khẩu, trả chung mã `401 Unauthorized` với thông điệp đồng nhất (`INVALID_CREDENTIALS`) để chống dò danh sách email trong hệ thống.
* **Responses:**
  * `200 OK`: Set `HttpOnly Cookie` + trả `{ user: UserProfileDto, accessToken: string }`.
  * `401 Unauthorized`: Sai thông tin đăng nhập.

### 3. `POST /api/v1/auth/demo-login` — Đăng nhập nhanh 1-Click theo Persona (Chỉ cho Dev/Demo)
* **Quyền truy cập:** `@Public()` nhưng bị kiểm soát bởi biến môi trường `ENABLE_DEMO_PERSONA_SWITCH`.
* **Request DTO (`DemoLoginDto`):**
  * `persona`: `'CUSTOMER_MINH' | 'ADVISOR_LAN' | 'MANAGER_HUNG'`.
* **Xử lý:**
  * Nếu `ENABLE_DEMO_PERSONA_SWITCH !== 'true'` $\rightarrow$ Trả ngay `403 Forbidden` (`DEMO_SWITCH_DISABLED`).
  * Nếu bật $\rightarrow$ Tìm đúng tài khoản Seed tương ứng, ký JWT và set `HttpOnly Cookie` giống hệt luồng Login chuẩn.

### 4. `POST /api/v1/auth/logout` — Đăng xuất & Xóa Cookie
* **Quyền truy cập:** `@Public()` (Idempotent — gọi khi token đã hết hạn vẫn xóa sạch cookie êm ái).
* **Xử lý:** `res.clearCookie(AUTH_COOKIE_NAME, { httpOnly: true, sameSite: 'lax', path: '/' })`.
* **Response:** `200 OK` `{ success: true }`.

### 5. `GET /api/v1/auth/me` — Lấy hồ sơ phiên hiện tại
* **Quyền truy cập:** Yêu cầu đăng nhập (`JwtAuthGuard`).
* **Xử lý:**
  * Truy vấn `users` theo `currentUser.sub` (tuyệt đối **không chọn cột `password_hash`**).
  * Nếu `role === 'CUSTOMER'`: Đính kèm danh sách `vehicles` của khách đó.
  * Nếu `role !== 'CUSTOMER'`: Đính kèm thông tin tóm tắt của `dealership` mà nhân viên trực thuộc.
* **Responses:**
  * `200 OK`: `CurrentUserResponseDto`.
  * `401 Unauthorized`: Chưa đăng nhập, Cookie trống hoặc JWT hết hạn/giả mạo.

---

## Phần 4: Ma Trận Phân Quyền & Cô Lập Dữ Liệu (`RBAC & Resource Ownership`)

Thiết lập `JwtAuthGuard` làm Global Guard mặc định trên toàn bộ ứng dụng NestJS (mặc định khóa, chỉ mở những route gắn `@Public()`), kết hợp `RolesGuard` và kiểm tra quyền sở hữu ở tầng Service:

| Nhóm Nghiệp vụ / API | Khách vãng lai (`@Public`) | Chủ xe (`CUSTOMER`) | Lễ tân (`SERVICE_ADVISOR`) | Quản lý (`WORKSHOP_MANAGER`) | Quy tắc cô lập dữ liệu (Chống IDOR) |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Xem Danh mục Cửa hàng, Gói dịch vụ & Giờ trống (`GET /availability`) | Cho phép | Cho phép | Cho phép | Cho phép | Chỉ trả trạng thái giờ trống, **không lộ thông tin cá nhân** khách khác. |
| Đặt lịch hẹn & Chat AI đặt lịch | Chặn (`401`) | Cho phép | Cho phép (Đặt hộ) | Cho phép | `CUSTOMER` chỉ được đặt cho `vehicle` thuộc chính `customer_id` của mình. |
| Xem / Hủy lịch hẹn cá nhân | Chặn (`401`) | Cho phép | Cho phép (Cùng xưởng) | Cho phép (Cùng xưởng) | `CUSTOMER` chỉ thấy/hủy lịch có `customer_id = sub`. Staff chỉ thao tác lịch thuộc `dealershipId` của mình. |
| Xem Dashboard ngày & Xác nhận khách đến trước 1h (`verify-arrival`) | Chặn (`401`) | Chặn (`403`) | Cho phép | Cho phép | Bắt buộc khớp `dealership_id = currentUser.dealershipId`. |
| Đổi Khoang bảo trì, Báo Thợ nghỉ ốm (`SICK_LEAVE`) & `Re-assign` | Chặn (`401`) | Chặn (`403`) | Chặn (`403`) | **Cho phép** | Bắt buộc khớp `dealership_id = currentUser.dealershipId`. |

---

## Phần 5: Tiêu Chí Nghiệm Thu Chặng F2 (Acceptance Criteria & Automated Tests)

Chặng `F2` chỉ được đánh dấu hoàn thành (`DONE`) khi vượt qua đủ 7 bài kiểm thử tự động sau:

- [x] **AC1 — Safe Customer Registration & Cookie Issuance:** `POST /auth/register` lưu mật khẩu đã băm `bcrypt`, luôn gán `role = 'CUSTOMER'` (kể cả khi cố tình gửi payload thừa), trả header `Set-Cookie` có cờ `HttpOnly; Path=/; SameSite=Lax`, và JSON trả về **không chứa** `password_hash`.
- [x] **AC2 — Credential Validation & Anti-Enumeration:** Đăng nhập đúng trả `200 OK` + Cookie; đăng nhập sai mật khẩu hoặc email không tồn tại đều trả `401 Unauthorized` đồng nhất; đăng ký trùng email trả `409 Conflict`.
- [x] **AC3 — Dual-Token Extractor (Cookie + Bearer):** Gọi `GET /auth/me` bằng `Cookie: kss_access_token=<jwt>` thành công `200 OK`, VÀ gọi bằng header `Authorization: Bearer <jwt>` (không gửi cookie) cũng thành công `200 OK`.
- [x] **AC4 — Clean Logout:** `POST /auth/logout` trả header xóa cookie (`Expires=Thu, 01 Jan 1970...` / `Max-Age=0`).
- [x] **AC5 — RBAC Role Enforcement:** Tài khoản `CUSTOMER` hoặc `SERVICE_ADVISOR` gọi thử vào route yêu cầu `@Roles('WORKSHOP_MANAGER')` nhận đúng `403 Forbidden`.
- [x] **AC6 — Dealership & Ownership Isolation (Anti-IDOR):** Nhân sự thuộc chi nhánh `HCM_Q1` gọi API vận hành của `HCM_Q7` nhận `403 Forbidden`; Khách hàng A thao tác lên xe/lịch hẹn của Khách hàng B bị từ chối.
- [x] **AC7 — Demo Switch Production Guard:** Khi đặt `ENABLE_DEMO_PERSONA_SWITCH=false`, endpoint `POST /auth/demo-login` lập tức từ chối với `403 Forbidden`.
