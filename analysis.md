# Phân Tích Hệ Thống Theo Design Thinking — The Unified Service Scheduler

Tài liệu này giải thích toàn bộ kiến trúc hệ thống (kết hợp **Lập trình truyền thống + AI**) từ gốc rễ con người và vận hành thực tế theo khung **Design Thinking (5 bước: Thấu cảm $\rightarrow$ Xác định bài toán $\rightarrow$ Ý tưởng $\rightarrow$ Kiến trúc hóa $\rightarrow$ Kiểm chứng)** dựa trên [requirement.md](file:///d:/AssignmentKeyloop/requirement.md).

---

## Phần 1: BIG PICTURE — Bức tranh toàn cảnh (Ví dụ dễ hình dung nhất)

Hãy hình dung **Xưởng dịch vụ ô tô** giống như **một Bệnh viện Chuyên khoa cho xe hơi**:
* Mỗi ca khám/mổ cho xe bắt buộc phải có **đồng thời 2 thứ trống liên tục** từ đầu đến cuối ca: **1 Phòng mổ (`Khoang sửa chữa - ServiceBay`)** + **1 Bác sĩ đúng chuyên khoa (`Kỹ thuật viên - Technician`)**.
* Thiếu 1 trong 2 thứ (còn cầu nâng nhưng hết thợ điện, hoặc còn thợ nhưng hết cầu nâng) thì xe đến cũng phải nằm chờ ngoài sân.

### Áp dụng 5 bước Design Thinking cho Big Picture

| Bước Design Thinking | Câu hỏi cốt lõi | Giải pháp thực tế của hệ thống chúng ta |
| :--- | :--- | :--- |
| **1. Empathize (Thấu cảm)** | Tại sao xưởng truyền thống bị loạn? | Dùng sổ giấy/Excel nên lễ tân nhận trùng giờ (**kẹt cầu nâng**), nhận xe điện lúc thợ điện nghỉ phép (**sai tay nghề**), hoặc khách đặt xong bùng kèo làm thợ ngồi chơi (**lãng phí khoang**). |
| **2. Define (Định nghĩa bài toán)** | Hệ thống phải đảm bảo điều gì bằng mọi giá? | Khi khách đặt lịch (dù cho ngày mai hay tuần sau, dù qua Web hay Chat AI), hệ thống phải **tìm và khóa chặt ngay lập tức 1 Khoang + 1 Thợ đúng bằng cấp** trong suốt thời gian làm xe, không cho ai đặt đè lên. |
| **3. Ideate (Ý tưởng kết hợp AI + Truyền thống)** | Làm sao vừa tiện cho khách, vừa nhàn cho xưởng? | • **Cho khách:** Rành xe thì bấm chọn giờ trên **Web**; không rành xe thì **Chat tự nhiên với AI** để AI tư vấn dịch vụ rồi đặt hộ.<br>• **Cho xưởng:** Máy tự động tạo sẵn **lịch khung 60 ngày tới**. Lễ tân chỉ cần **gọi nhắc trước 1 giờ**; Quản lý chỉ cần can thiệp khi **thợ nghỉ ốm đột xuất**. |
| **4. Prototype (Kiến trúc 4 mảnh ghép)** | Bên dưới Backend gồm những bộ phận nào? | Chỉ gồm **4 bộ phận đơn giản** phối hợp với nhau (xem sơ đồ ngay bên dưới). |
| **5. Test (Kiểm chứng - 7 Invariants)** | Khi nào coi là thành công? | 100 người bấm đặt cùng 1 giây vào 1 cầu nâng cuối cùng thì **chỉ đúng 1 người đặt được**, 99 người còn lại được báo hết chỗ an toàn; khách hủy lịch là Khoang & Thợ mở lại ngay lập tức. |

### Sơ đồ 4 Mảnh ghép của Hệ thống (Nhìn từ trên xuống)

```mermaid
flowchart TD
    subgraph KenhKhachHang["1. KÊNH GIAO TIẾP KHÁCH HÀNG"]
        WebUI["Giao diện Web chọn giờ truyền thống"]
        AIChat["Cửa sổ Chat AI (Prompt Chain + Bedrock + RAG): Chỉ nghe hiểu & tư vấn gói dịch vụ, KHÔNG tự ghi DB"]
    end

    subgraph BoNaoTrungTam["2. BỘ NÃO XẾP LỊCH TRUNG TÂM (Backend Truyền thống - Chính xác 100%)"]
        Engine["Bộ kiểm tra & Khóa chỗ tức thì (ACID Transaction): Tìm 1 Khoang rảnh + 1 Thợ đúng nghề rảnh liên tục"]
    end

    subgraph BaCuonSoDB["3. BA BẢNG DỮ LIỆU TRONG POSTGRESQL"]
        T1["Table 1 - Lịch Khoang theo ngày (bay_daily_schedules): Khoang nào mở cửa, khoang nào bảo trì/nghỉ lễ"]
        T2["Table 2 - Lịch Thợ theo ngày (technician_daily_rosters): Thợ nào đi làm ca nào, thợ nào nghỉ ốm"]
        T3["Table 3 - Sổ Lịch Hẹn (appointments): Giữ chỗ cứng (CONFIRMED) gắn 4 thông tin: Khách + Xe + Khoang + Thợ"]
    end

    subgraph CongCuVanHanh["4. CÔNG CỤ VẬN HÀNH XƯỞNG & JOB NGẦM"]
        Job["Background Job cuốn chiếu: Tự động in sẵn dòng lịch cho Table 1 & Table 2 luôn đủ 60 ngày tới"]
        Reception["Lễ tân gọi trước 1 giờ: Xác nhận khách tới (VERIFIED) hoặc Hủy (CANCELLED) để nhả khoang"]
        Manager["Quản lý xử lý sự cố: Đánh dấu thợ ốm ở Table 2 -> Tự động chuyển lịch (Re-assign) sang thợ khác"]
    end

    WebUI --> Engine
    AIChat --> Engine
    Engine --> T1
    Engine --> T2
    Engine --> T3
    Job -. "Tạo sẵn khung lịch 60 ngày" .-> T1
    Job -. "Tạo sẵn ca trực 60 ngày" .-> T2
    Reception --> T3
    Manager --> T2
    Manager --> T3
```

---

## Phần 2: DESIGN THINKING CHO TỪNG PERSONA (Ai dùng gì và Hệ thống chạy ra sao?)

Đề bài xác định **3 nhóm người dùng chính** ([requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L71-L77)). Dưới đây là hành trình của từng người để bạn thấy rõ **tại sao mỗi bảng dữ liệu và mỗi tính năng AI/Truyền thống lại tồn tại**:

---

### Persona 1: Chủ xe — Anh Minh (`Vehicle Owner`)

1. **Empathize (Nỗi đau thực tế):**
   * Anh Minh không rành kỹ thuật: chỉ biết *"xe chạy được 40.000 km"* hoặc *"đạp phanh nghe tiếng kêu két két"*, không biết phải chọn gói dịch vụ nào trên menu dài dằng dặc.
   * Anh muốn đặt lịch cho **sáng Thứ Bảy tuần sau** (tức là đặt trước 7 ngày), và ghét nhất cảnh ra đến nơi bị báo hết cầu nâng.
2. **Define (Hệ thống cần giúp gì?):**
   * Dịch câu nói đời thường của anh Minh thành đúng mã dịch vụ kỹ thuật (biết mất bao nhiêu phút, cần thợ bằng cấp gì) và khóa chắc chắn chỗ trống cho Thứ Bảy tuần sau.
3. **Ideate (Giải pháp trải nghiệm):**
   * Nếu anh Minh biết rõ cần làm gì $\rightarrow$ Mở **Web chọn giờ** bấm 3 cú click là xong.
   * Nếu anh Minh không chắc $\rightarrow$ Nhắn vào **Chat AI**: *"Xe CR-V của anh chạy 4 vạn km, sáng thứ 7 tuần sau bên Quận 7 rảnh không?"*
4. **Kiến trúc bên dưới phục vụ Anh Minh như thế nào? (Giải thích dễ hiểu về `Prompt Chain + Bedrock`):**
   Thay vì để 1 con AI tự tung tự tác (dễ bịa giờ trống hoặc tự ý đặt lịch khi khách chưa đồng ý), ta chia AI thành **dây chuyền 4 bước nhỏ (Prompt Chain)** cực kỳ an toàn:
   * **Bước 1 (Đọc hiểu câu chat):** AI đọc câu của anh Minh, tách ra phiếu nháp: `Xe = CR-V`, `Mô tả = 40.000 km`, `Chi nhánh = Quận 7`, `Giờ mong muốn = 09:00 Thứ 7 tuần sau`.
   * **Bước 2 (Tra sổ tay bảo dưỡng - RAG):** Vì anh Minh chưa chọn tên gói dịch vụ chuẩn, AI tra cứu Sổ tay kỹ thuật lưu trong DB $\rightarrow$ Biết ngay 40.000 km ứng với gói **`Bảo dưỡng cấp lớn` (mất `120 phút`, cần thợ có chứng chỉ `GENERAL_MAINTENANCE`)**.
   * **Bước 3 (Nhờ Bộ não truyền thống kiểm tra chỗ):** Code truyền thống mở **Table 1** và **Table 2** của ngày Thứ Bảy tuần sau (đã được Background Job tạo sẵn từ trước!), đối chiếu với **Table 3 (`appointments`)** xem khung `09:00 – 11:00` có Khoang và Thợ nào rảnh suốt 120 phút không. Thấy còn trống, AI nhắn lại: *"9h–11h sáng Thứ 7 còn chỗ, làm mất 2 tiếng, anh xác nhận đặt nhé?"*
   * **Bước 4 (Khách gõ "OK chốt" $\rightarrow$ Khóa sổ):** Chỉ khi anh Minh gõ đồng ý, Bộ não truyền thống mới khóa chặt **`Khoang #2` + `Thợ Trần Văn B`** và ghi vào **Table 3** với trạng thái `CONFIRMED`.
5. **Test (Tình huống thực tế kiểm chứng):**
   * Giả sử đúng lúc anh Minh bấm "OK chốt", có 1 vị khách khác trên Web vừa nhanh tay lấy mất cầu nâng cuối cùng lúc `09:00` cách đó nửa giây $\rightarrow$ Bộ não truyền thống chặn lại (`409 Conflict`), và AI lịch sự báo ngay: *"Tiếc quá khung 09:00 vừa kín chỗ, xưởng còn trống lúc 11:00 cùng ngày, anh đổi sang 11:00 nhé?"*

---

### Persona 2: Lễ tân / Cố vấn dịch vụ — Chị Lan (`Service Advisor`)

1. **Empathize (Nỗi đau thực tế):**
   * Chị Lan tiếp khách qua điện thoại và tại quầy. Nỗi ám ảnh lớn nhất của xưởng là **Khách đặt lịch online cho vui rồi không đến (No-show)**: Cầu nâng để trống, thợ ngồi không suốt 2 tiếng, trong khi khách vãng lai chạy xe tới cửa xin làm thì chị Lan lại phải từ chối vì tưởng kín lịch!
2. **Define (Hệ thống cần giúp gì?):**
   * Vừa tuân thủ luật của đề bài (**lúc đặt phải `CONFIRMED` và giữ chỗ ngay**), vừa giúp chị Lan kiểm tra lại trước giờ hẹn **1 tiếng** để nếu khách hủy thì thu hồi lại cầu nâng kịp thời.
3. **Ideate (Giải pháp trải nghiệm):**
   * Trên màn hình của chị Lan có mục **"Cần gọi xác nhận (Trước giờ hẹn 60 phút)"**. Chị nhấc máy gọi 30 giây rồi bấm `Khách xác nhận đến` hoặc `Khách báo hủy`.
4. **Kiến trúc bên dưới phục vụ Chị Lan như thế nào?**
   * Trong **Table 3 (`appointments`)**, mỗi lịch hẹn có **2 cột trạng thái tách biệt** (đây chính là điểm giúp không xung đột với đề bài):
     1. `status`: Trạng thái giữ tài nguyên chính (`CONFIRMED` $\rightarrow$ `IN_PROGRESS` $\rightarrow$ `COMPLETED` hoặc `CANCELLED`). Ngay lúc khách đặt là `CONFIRMED` luôn.
     2. `arrival_confirmation_status`: Trạng thái gọi nhắc của lễ tân (`UNVERIFIED` $\rightarrow$ `VERIFIED`).
   * Trước giờ hẹn 1 tiếng, chị Lan gọi cho khách:
     * **Nếu khách xác nhận đang tới:** Chị bấm chuyển sang `VERIFIED` $\rightarrow$ Xưởng yên tâm chuẩn bị phụ tùng đón xe.
     * **Nếu khách báo bận không tới nữa:** Chị bấm hủy (`status = CANCELLED`) $\rightarrow$ Ngay lập tức `Khoang #2` và `Thợ B` được **giải phóng tự động**, khách vãng lai ngoài cổng hoặc khách khác trên Web đặt vào khung giờ đó được ngay!
5. **Test (Tình huống thực tế kiểm chứng):**
   * Kiểm chứng **Invariant #7** của đề bài: Ngay giây tiếp theo sau khi chị Lan chuyển lịch sang `CANCELLED`, một yêu cầu đặt lịch mới vào đúng khung giờ đó phải thành công mỹ mãn.

---

### Persona 3: Quản lý xưởng — Anh Hùng (`Workshop Controller / Manager`)

1. **Empathize (Nỗi đau thực tế):**
   * Anh Hùng quản lý cả cửa hàng (giờ mở cửa 08:00–17:00, ngày nghỉ lễ, 10 khoang sửa chữa, 15 kỹ thuật viên).
   * **Nỗi đau 1:** Nếu bắt anh sáng nào cũng vào phần mềm xếp ca từng người mới mở cổng đặt lịch thì khách trên mạng không thể đặt trước cho tuần sau được, mà anh cũng kiệt sức vì thao tác lặp đi lặp lại.
   * **Nỗi đau 2:** Sáng nay 07:30, thợ Nam (đã có 3 xe đặt lịch sửa trong ngày) gọi điện báo sốt cao nghỉ ốm! Anh Hùng phải tìm thợ khác thay thế thật nhanh mà không được gán nhầm thợ thiếu bằng cấp.
   * **Nỗi đau 3:** Xưởng chỉ có 2 thợ bậc cao sửa được **Pin xe điện (EV)**. Nếu sáng sớm máy tự động lấy luôn 2 ông thợ quý hiếm này đi rửa kim phun / thay nhớt xe xăng, đến trưa có xe điện vào sửa sẽ bị từ chối!
2. **Define (Hệ thống cần giúp gì?):**
   * Tự động hóa lịch làm việc bình thường cho nhiều tuần tới; anh Hùng chỉ cần ra tay xử lý **ngoại lệ (nghỉ ốm, bảo trì cầu nâng, nghỉ lễ)** và hệ thống phải biết **ưu tiên giữ thợ chuyên gia cho việc khó**.
3. **Ideate & Kiến trúc bên dưới phục vụ Anh Hùng như thế nào?**
   * **Giải quyết Nỗi đau 1 — Background Job "Cuốn chiếu 60 ngày" + Table 1 & Table 2:**
     * Anh Hùng chỉ cấu hình 1 lần: Cửa hàng có bao nhiêu khoang, mở cửa mấy giờ, ngày nghỉ lễ nào, nhân viên nào thuộc cửa hàng và làm ca chuẩn nào.
     * Hệ thống chạy **Background Job tự động** sinh sẵn các hàng dữ liệu vào **Table 1 (`bay_daily_schedules` - quản lý Khoang từng ngày)** và **Table 2 (`technician_daily_rosters` - quản lý Thợ từng ngày)** luôn phủ trước **60 ngày**.
     * *Tại sao phải luôn phủ trước 60 ngày thay vì đợi đầu tháng mới chạy 1 lần?* Vì nếu đợi ngày 1/1 mới chạy job tạo lịch tháng 1, thì ngày 29/12 anh Minh (Persona 1) muốn đặt lịch cho ngày 2/1 sẽ không đặt được! Phủ cuốn chiếu 60 ngày giúp lúc nào kho lịch tương lai cũng đầy đặn.
   * **Giải quyết Nỗi đau 2 — Đánh dấu nghỉ ốm & Điều phối lại (`Re-assign`) trên Table 2:**
     * Khi thợ Nam báo ốm lúc 07:30 sáng, anh Hùng vào **Table 2** của ngày hôm nay đổi trạng thái thợ Nam sang `SICK_LEAVE`.
     * Hệ thống lập tức: (1) Khóa không cho khách mới đặt vào thợ Nam nữa, và (2) Chạy chức năng **`Re-assign`**: tự tìm thợ khác trong cửa hàng đang đi làm (Table 2) + có cùng chứng chỉ nghề + đang rảnh đúng khung giờ đó (Table 3) để chuyển 3 chiếc xe của thợ Nam sang. Nếu có ca sửa xe điện mà không còn ai thay được, hệ thống báo cảnh báo đỏ để chị Lan gọi khách dời giờ.
   * **Giải quyết Nỗi đau 3 — Thuật toán "Giữ thợ chuyên gia" (`Skill Conservation`):**
     * Khi khách đặt gói *Bảo dưỡng phổ thông*, nếu cả Thợ Thường (1 chứng chỉ) và Thợ Chuyên Gia EV (3 chứng chỉ) cùng rảnh, Bộ não xếp lịch sẽ **tự động chọn Thợ Thường trước** và chọn người đang ít việc hơn trong ngày.
4. **Test (Tình huống thực tế kiểm chứng):**
   * Khi Re-assign lịch sửa xe điện của thợ nghỉ ốm, nếu xưởng chỉ còn thợ bảo dưỡng thường rảnh, hệ thống bắt buộc từ chối gán bừa (**bảo vệ Invariant #4: Đúng năng lực chuyên môn**).

---

## Phần 3: Tóm tắt các Đánh đổi (Tradeoffs) bằng Ngôn ngữ Đời thường

Khi giám khảo hỏi *"Tại sao bạn thiết kế như vậy mà không làm cách khác?"*, đây là 4 câu trả lời gãy gọn nhất:

1. **Tại sao tách riêng Table 1 (Lịch Khoang), Table 2 (Lịch Thợ) và Table 3 (Lịch Hẹn) thay vì băm nhỏ ngày thành hàng chục ô hẹn trống 30 phút?**
   * *Lý do:* Dịch vụ sửa xe có ca 45 phút, 60 phút, 120 phút... Nếu băm thành ô 30 phút sẵn trong bảng Lịch hẹn sẽ tạo ra hàng vạn dòng trống vô nghĩa (vi phạm yêu cầu bảng `Appointment` chỉ lưu lịch đã xác nhận đủ 4 thông tin Khách - Xe - Khoang - Thợ). Tách Table 1 & Table 2 theo **từng ngày** vừa giúp vẽ các hàng ngang trên Dashboard cực dễ, vừa giúp khi 2 người đặt lịch khác ngày nhau (người đặt Thứ 6, người đặt Thứ 7) máy chỉ khóa đúng ngày người đó đặt, không làm chậm người kia.
2. **Tại sao dùng Dây chuyền AI 4 bước (`Prompt Chain`) gọi xuống Backend truyền thống thay vì giao toàn quyền cho 1 con AI tự động?**
   * *Lý do:* Đặt lịch sửa xe cần độ chính xác tuyệt đối như chuyển tiền ngân hàng (không được phép "ảo giác" báo nhầm giờ trống). Dùng `Prompt Chain` giúp nhốt AI vào đúng vai trò **"Thông dịch viên & Tư vấn viên"**, còn quyền quyết định còn chỗ hay hết chỗ do **Code truyền thống + PostgreSQL** nắm giữ 100%. Đồng thời tốc độ phản hồi nhanh gấp đôi (1–2 giây) và người chấm bài không có tài khoản AWS vẫn chạy thử hệ thống ở máy cá nhân được.
3. **Tại sao khách đặt lịch là chốt `CONFIRMED` ngay mà vẫn có bước Lễ tân gọi trước 1 tiếng?**
   * *Lý do:* Chốt `CONFIRMED` ngay lúc đặt để giữ chắc cầu nâng và thợ cho khách (đúng 100% yêu cầu đề bài, chống nhận quá tải). Còn bước gọi trước 1 tiếng là lớp bảo vệ vận hành thực tế giúp phát hiện sớm khách bùng lịch để hủy (`CANCELLED`) và thu hồi lại cầu nâng cho khách vãng lai.
4. **Tại sao không giữ chỗ tạm 5 phút lúc khách đang gõ phím chat với AI?**
   * *Lý do:* Nếu ai mở cửa sổ chat hỏi giờ xong treo máy đó cũng bị khóa cầu nâng 5 phút thì xưởng sẽ bị "kẹt lịch ảo" dù chẳng có ai đặt thật. Chỉ khóa khi khách xác nhận chốt giúp hệ thống sạch và công bằng; nếu lỡ chậm tay mất chỗ, AI chỉ mất 1 giây để gợi ý ngay khung giờ trống kế tiếp.

---

## Phần 4: Phạm vi Code cần làm (Theo Hướng 1 — Backend Focused)

Nhờ đi theo **Hướng 1** của [requirement.md](file:///d:/AssignmentKeyloop/requirement.md#L111-L120), bạn không phải tốn thời gian làm giao diện phức tạp mà chỉ cần xây dựng một Backend gọn, sắc nét gồm:

1. **PostgreSQL Database:** Các bảng Cửa hàng, Khách, Xe, Gói dịch vụ, Kỹ thuật viên (kèm kỹ năng), Khoang, cùng **Table 1 (`bay_daily_schedules`)**, **Table 2 (`technician_daily_rosters`)**, **Table 3 (`appointments`)** và kho kiến thức bảo dưỡng nhỏ cho RAG.
2. **Background Job cuốn chiếu:** Hàm tự động sinh dữ liệu 60 ngày tới cho Table 1 & Table 2 (có cả API trigger để demo trực tiếp trong video).
3. **Bộ RESTful APIs cốt lõi (kèm Swagger `openapi.yaml`):**
   * Cho Chủ xe (Web): `GET /availability` (xem giờ trống), `POST /appointments` (đặt lịch chống trùng giờ).
   * Cho Chủ xe (AI Chat): `POST /chat/booking` (chạy Prompt Chain 4 bước + Bedrock/Mock + RAG).
   * Cho Lễ tân: `GET /dashboard/daily`, `PATCH /appointments/:id/verify-arrival`, `PATCH /appointments/:id/cancel`.
   * Cho Quản lý xưởng: `PATCH /rosters/technicians/:id` (báo nghỉ ốm) & `POST /appointments/:id/reassign`.
4. **Bộ Test tự động:** Chứng minh trọn vẹn 7 điều kiện bất biến (đặc biệt là bài test bắn 20–50 request đặt lịch cùng 1 thời điểm vào 1 khoang trống cuối cùng, chỉ 1 thành công và phần còn lại trả `409 Conflict`).
