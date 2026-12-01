# Feature Spec F5: Conversational AI Booking Backend (100% Unified Bedrock Agent, Hybrid RAG, Guardrails & Terraform)

* **Feature ID:** `F5`
* **Trạng thái:** `DONE` (Đã triển khai Terraform IaC, Unified Bedrock Agent ROC, Hybrid `pgvector` RAG & vượt qua 100% Tests `AC1`–`AC8`)
* **Phụ thuộc:** [F1-database-schema-and-seed.md](file:///d:/AssignmentKeyloop/context/features/F1-database-schema-and-seed.md), [F2-auth-login-register.md](file:///d:/AssignmentKeyloop/context/features/F2-auth-login-register.md), [F3-core-availability-and-booking-engine.md](file:///d:/AssignmentKeyloop/context/features/F3-core-availability-and-booking-engine.md), [coding-standard.md](file:///d:/AssignmentKeyloop/context/coding-standard.md), [ai-interaction.md](file:///d:/AssignmentKeyloop/context/ai-interaction.md)
* **Mục tiêu cốt lõi:** Xây dựng phân hệ Đặt lịch Hội thoại AI đồng nhất dùng **100% AWS Bedrock Agent (`RETURN_CONTROL`)** cho mỗi request (không tách rời thành nhiều lời gọi LLM chồng chéo), kết hợp **Hybrid Vector RAG (`Titan Embeddings v2` + `pgvector`) trên bộ 10 `Service Guides`**, **Validate Input/Output 2 chiều**, **Terraform IaC**, và tối ưu chi phí theo chuẩn **FinOps** (`bedrock_session_id` + SQL Long-Term Context \$0).

---

## Phần 1: Bức Tranh Kỹ Thuật & Chiến Lược Tối Ưu Chi Phí (FinOps)

### 1.1. Vai Trò Của Từng Thành Phần Trong Kiến Trúc "100% Unified Bedrock Agent"

| Thứ tự | Kỹ thuật áp dụng | Công nghệ cụ thể | Giải quyết bài toán gì? |
| :---: | :--- | :--- | :--- |
| **0** | **Infrastructure as Code (IaC)** | **Terraform (`hashicorp/aws >= 5.70`)** | Khởi tạo tự động bằng `terraform apply`: S3 Bucket đồng bộ 10 `Service Guides`, IAM Role, **Bedrock Guardrail**, và **Bedrock Agent (`RETURN_CONTROL`)** gắn sẵn Guardrail. |
| **1** | **Prompt Input Validation** | **Zod Sanitizer + Escape XML `<customer_message>` + Guardrail tích hợp trong Agent** | Lọc độ dài/ký tự ẩn, khóa thẻ XML chống thoát ngữ cảnh, và dùng thẳng Guardrail gắn bên trong Agent (`PROMPT_ATTACK = HIGH`, `DENIED_TOPICS`) — tiết kiệm 1 vòng gọi mạng rời! |
| **2** | **Unified Bedrock Agent (`sessionId` + SQL Context)** | **`InvokeAgentCommand` (`Amazon Nova Pro` / `Claude 3.5 Haiku` / `Nova Lite`)** | Điều phối toàn bộ hội thoại đa lượt qua `bedrock_session_id` (`TTL = 15p`). Thay vì bật `bedrock_memory_id` tốn phí ngầm mà chỉ nhớ được 30 ngày, NestJS tiêm trực tiếp **Danh sách Xe + Đại lý quen thuộc từ PostgreSQL** vào `sessionAttributes` với chi phí **\$0**! |
| **3** | **Hybrid Vector RAG (Tool #1 của Agent)** | **`amazon.titan-embed-text-v2:0` (`1024-dim`) + PostgreSQL `pgvector` (HNSW) + BM25** | Khi khách hỏi triệu chứng/mốc km/chính sách, Agent tự viết câu truy vấn kỹ thuật và gọi Tool `searchServiceGuides` qua `RETURN_CONTROL` để lấy Top-3 đoạn từ 10 file `Service Guides` (`score >= 0.55`). |
| **4** | **Deterministic Booking Tools (Tool #2, #3, #4)** | **NestJS `RETURN_CONTROL` + `Server-Side Confirmation Gate`** | Thực thi `checkSlotAvailability`, `createConfirmedAppointment` (chỉ mở khóa ở lượt kế tiếp khi `turn > proposalTurn`), và `cancelMyAppointment` trực tiếp trên PostgreSQL local. |
| **5** | **Prompt Output Validation & Persistence** | **Bedrock `CONTEXTUAL_GROUNDING >= 0.75` + `DB-Backed Booking Proof` + PostgreSQL Chat Log** | Chống bịa kiến thức ngoài `Service Guides`, cấm tuyệt đối văn bản trả về chứa mã lịch hẹn ảo nếu DB chưa commit, và lưu bền vững vào `chat_sessions` + `chat_messages` (bấm F5 không mất lịch sử). |

---

### 1.2. Bảng Phân Tích Chi Phí Thực Tế (FinOps Justification Cho System Design Doc)

Một tin nhắn hỏi tư vấn + kiểm tra giờ trống kích hoạt trung bình **3 vòng suy luận nội bộ** bên trong Bedrock Agent (`~9.200 Input Tokens` + `550 Output Tokens`):

| Cấu hình Model trong `variables.tf` | Chi phí / **1 câu chat** | Chi phí / **1.000 câu chat** | Khuyến nghị sử dụng |
| :--- | :---: | :---: | :--- |
| **`Amazon Nova Lite`** (`$0.06/1M In`, `$0.24/1M Out`) | **`~$0.0011`** *(~28 VNĐ)* | **`~$1.10`** | Rất tốt khi chạy thử nghiệm số lượng lớn lúc phát triển. |
| **`Amazon Nova Pro` / `Claude 3.5 Haiku`** (`$0.80/1M In`, `$3.20–$4/1M Out`) | **`~$0.0095`** *(~240 VNĐ)* | **`~$9.50`** | **Mặc định khuyến nghị:** Cân bằng hoàn hảo giữa độ thông minh tiếng Việt, gọi Tool chuẩn xác và chi phí thấp. |
| **`Claude 3.5 Sonnet v2`** (`$3.00/1M In`, `$15.00/1M Out`) | **`~$0.0360`** *(~920 VNĐ)* | **`~$36.25`** | Chỉ dùng nếu cần suy luận cực phức tạp. |

> **Quyết định Tradeoff về `bedrock_memory_id` (`SESSION_SUMMARY`):**
> Bật `SESSION_SUMMARY` trên Bedrock làm tăng `~25%` chi phí token (do mỗi khi hết phiên Bedrock tự gọi ngầm LLM tóm tắt lại toàn bộ hội thoại) nhưng chỉ lưu tối đa **`30 ngày`**, không phù hợp chu kỳ bảo dưỡng ô tô (`3–6 tháng/lần`). Do đó Terraform đặt mặc định `enable_agent_memory = false` và dùng truy vấn SQL tiêm hồ sơ Xe + Chi nhánh gần nhất của khách vào `promptSessionAttributes` đầu phiên (**chi phí \$0, nhớ vĩnh viễn nhiều năm**).

---

## Phần 2: Đặc Tả Bộ 10 Tài Liệu `Service Guides` & Pipeline Hybrid RAG

### 2.1. `Service Guides` Gồm Những Gì? (Cấu Trúc Mẫu & Bảng Chi Tiết 10 Tài Liệu Chuẩn)

Toàn bộ tài liệu kiến thức đặt tại thư mục `docs/service-guides/` (vừa được Terraform đẩy lên S3 làm nguồn lưu trữ chuẩn, vừa được script `npm run rag:ingest` cắt chunk và tạo vector nạp vào PostgreSQL).

Mỗi file Markdown tuân thủ **cấu trúc YAML Frontmatter + 3 mục chuẩn** để khi cắt đoạn (chunking) không bao giờ bị đứt gãy ý nghĩa:

```markdown
---
guide_id: "SG-02"
slug: "major-maintenance-40k-80k"
title: "Quy chuẩn Bảo dưỡng Định kỳ Cấp lớn (40.000 km / 80.000 km)"
category: "MILEAGE_SCHEDULE"
recommended_service_code: "MAINT_MAJOR_40K"
duration_minutes: 120
required_skill: "GENERAL_MAINTENANCE"
compatible_powertrains: ["ICE", "HYBRID", "EV"]
is_bookable_online: true
---
## 1. Dấu hiệu & Cột mốc ODO áp dụng
Áp dụng cho xe đạt mốc 40.000 km, 80.000 km hoặc 120.000 km (khách thường gọi là "4 vạn", "8 vạn")...

## 2. Danh mục công việc kỹ thuật & Thời lượng (120 phút)
Thay dầu máy, lọc dầu, dầu phanh, kiểm tra/thay dầu hộp số, nước làm mát, lọc gió động cơ & điều hòa, đảo lốp...

## 3. Khuyến nghị đặt lịch & Lưu ý cho Chủ xe
Yêu cầu cầu nâng tiêu chuẩn và kỹ thuật viên chứng chỉ GENERAL_MAINTENANCE liên tục trong 120 phút...
```

#### Bảng Danh Mục Chi Tiết 10 File `Service Guides`:

| Mã tài liệu | Tên file trong `docs/service-guides/` | Nhóm (`category`) | Mã dịch vụ ánh xạ (`service_code`) | Nội dung kiến thức cụ thể phục vụ tư vấn Chat |
| :---: | :--- | :---: | :---: | :--- |
| **`SG-01`** | `SG-01-minor-maintenance-10k.md` | `MILEAGE_SCHEDULE` | `MAINT_MINOR_10K` (`60p`) | Mốc `5.000 / 10.000 / 20.000 / 30.000 km` ("1 vạn", "thay nhớt"): thay dầu động cơ, lọc dầu, kiểm tra nhanh 20 hạng mục. Ghi rõ **chỉ áp dụng `ICE` & `HYBRID`**, xe thuần điện `EV` không dùng gói thay dầu máy này. |
| **`SG-02`** | `SG-02-major-maintenance-40k.md` | `MILEAGE_SCHEDULE` | `MAINT_MAJOR_40K` (`120p`) | Mốc `40.000 / 80.000 km` ("4 vạn", "8 vạn"): bảo dưỡng tổng thể cấp lớn toàn bộ chất lỏng, lọc, bugi, phanh, gầm. Áp dụng cho mọi dòng xe, mất trọn `2 giờ`. |
| **`SG-03`** | `SG-03-brake-and-suspension.md` | `SYMPTOM_GUIDE` | `BRAKE_SUSPENSION` (`90p`) | Triệu chứng: đạp phanh kêu két két/rít kim loại, chân phanh hẫng hoặc rung bàn đạp, vô lăng lệch lái, gầm kêu lục cục khi qua ổ gà. Cần thợ `BRAKE_CHASSIS`. |
| **`SG-04`** | `SG-04-ac-and-climate-control.md` | `SYMPTOM_GUIDE` | `AC_CLIMATE_SERVICE` (`90p`) | Triệu chứng: điều hòa chỉ ra gió nóng buổi trưa, lạnh yếu, có mùi hôi ẩm mốc khi bật quạt gió, tiếng kêu lốc lạnh. Cần thợ `AC_ELECTRICAL`. |
| **`SG-05`** | `SG-05-ev-hybrid-high-voltage.md` | `SYMPTOM_GUIDE` | `EV_HV_BATTERY_DIAG` (`180p`) | Triệu chứng xe `EV / HYBRID`: sạc AC/DC báo lỗi không vào điện, sụt dung lượng pin nhanh, đèn cảnh báo hệ thống điện cao áp/cách điện, bảo dưỡng hệ thống làm mát pin. Bắt buộc kỹ thuật viên có chứng chỉ an toàn **`EV_HIGH_VOLTAGE`**. |
| **`SG-06`** | `SG-06-general-diagnostics-warning-lights.md` | `SYMPTOM_GUIDE` | `GENERAL_DIAGNOSTICS` (`45p`) | Triệu chứng mơ hồ: nổi đèn vàng Check Engine ("cá vàng"), đèn ABS/ESP/Túi khí, máy rung nhẹ hoặc có tiếng động lạ chưa xác định vị trí. Dùng máy chẩn đoán chuyên hãng quét lỗi trong `45 phút` (`DIAGNOSTICS`). |
| **`SG-07`** | `SG-07-booking-arrival-cancellation-policy.md` | `WORKSHOP_POLICY` | `null` *(Chính sách)* | Quy tắc đặt lịch: khách online đặt trước từ `2 giờ` đến `30 ngày`; giờ làm việc `08:00–17:00` (Thứ 2 – Thứ 7); Lễ tân gọi điện xác nhận lại trước giờ hẹn `60 phút`; khách nên đến sớm `10 phút`, trễ quá `20 phút` không báo trước xưởng sẽ phải xếp lại lịch. |
| **`SG-08`** | `SG-08-out-of-scope-collision-bodywork.md` | `WORKSHOP_POLICY` | `null` (`is_bookable_online: false`) | **Ngoài phạm vi đặt lịch tự động:** Đồng sơn, gò hàn móp méo thân vỏ, tai nạn bảo hiểm (thời gian nằm xưởng `3–7 ngày`, phụ thuộc duyệt giám định bảo hiểm). Hướng dẫn khách mang xe qua quầy Cố vấn dịch vụ hoặc gọi hotline xưởng. |
| **`SG-09`** | `SG-09-out-of-scope-overhaul-illegal-tuning.md` | `WORKSHOP_POLICY` | `null` (`is_bookable_online: false`) | **Ngoài phạm vi đặt lịch tự động:** Đại tu hạ máy nhiều ngày (cần đặt gói `GENERAL_DIAGNOSTICS` 45p khám trước) và **từ chối tuyệt đối** các yêu cầu độ chế sai quy chuẩn đăng kiểm (độ pô nổ, cắt khí thải, độ đèn gây chói). |
| **`SG-10`** | `SG-10-warranty-pricing-parts-faq.md` | `WORKSHOP_POLICY` | `null` *(Chính sách)* | Giải đáp về phụ tùng chính hãng, quy trình báo giá minh bạch trước khi thay thế vật tư tại cầu nâng, và quyền lợi giữ nguyên bảo hành hãng khi bảo dưỡng định kỳ đúng mốc. |

### 2.2. Pipeline Chunking, Embedding & Hybrid Retrieval
1. **Contextual Heading Chunking:** Tách theo từng thẻ `## `, ghép nhãn ngữ cảnh `[Guide: SG-02 | Service: MAINT_MAJOR_40K | Powertrains: ...]` vào đầu mỗi đoạn (`200–400 tokens`).
2. **Vector Embedding:** Nhúng bằng `amazon.titan-embed-text-v2:0` (`1024` chiều, `normalize: true`), lưu vào bảng `rag_document_chunks` (`pgvector` HNSW index + `tsvector` GIN index).
3. **Hybrid Search Formula:**
   $$\text{hybrid\_score} = 0.7 \times (1 - (\text{embedding} \Leftrightarrow \vec{q})) + 0.3 \times \text{norm\_ts\_rank}(\text{search\_vector}, q)$$
   Lọc trước theo `vehiclePowertrain` (nếu đã biết xe), lấy tối đa `Top-3 chunks` đạt ngưỡng `hybrid_score >= 0.55`.

---

## Phần 3: Luồng Xử Lý Khép Kín & Validate 2 Chiều

*(Xem kịch bản chạy từng bước kèm biến đổi Database chi tiết tại [ai-chatbot-runbook.md](file:///d:/AssignmentKeyloop/context/ai-chatbot-runbook.md))*

```mermaid
flowchart TD
    UserMsg["Tin nhắn Khách hàng + Cookie JWT"] --> Step1["BƯỚC 1 - VALIDATE INPUT (NestJS): Zod Length/Charset + Escape thẻ < > + Tải/Tạo chat_sessions & Lưu dòng USER vào chat_messages"]
    Step1 --> Step2["BƯỚC 2 - GỌI UNIFIED BEDROCK AGENT (InvokeAgentCommand): Truyền bedrock_session_id + SQL Context (Xe của khách, Ngày giờ hiện tại) + Guardrail tích hợp chặn PROMPT_ATTACK"]

    Step2 --> AgentCheck{"Guardrail chặn hoặc Agent yêu cầu gọi Tool (RETURN_CONTROL)?"}
    AgentCheck -- "Guardrail chặn Jailbreak / Off-topic" --> SaveBlock["Ghi dòng SYSTEM_BLOCK vào chat_messages & Trả thông báo từ chối an toàn"]

    AgentCheck -- "ROC Tool #1: searchServiceGuides" --> ExecRag["BƯỚC 3A - HYBRID RAG: Titan Embed v2 + pgvector HNSW + BM25 -> Trả Top-3 đoạn Service Guides (kèm cờ is_bookable_online)"]
    ExecRag --> Step2

    AgentCheck -- "ROC Tool #2: checkSlotAvailability" --> ExecAvail["BƯỚC 3B - KIỂM TRA LỊCH TRỐNG: Zod Validate -> AvailabilityService (F3) -> Lưu pending_proposal (proposalTurn) vào chat_sessions"]
    ExecAvail --> Step2

    AgentCheck -- "ROC Tool #3: createConfirmedAppointment" --> Gate{"Qua được Confirmation Gate? (turn_count > proposalTurn)"}
    Gate -- "Chưa qua (Khách chưa xác nhận ở lượt sau)" --> RejectEarly["Chặn ghi DB! Trả CONFIRMATION_REQUIRED nhắc Agent hỏi khách xác nhận trước"]
    RejectEarly --> Step2
    Gate -- "Đã qua" --> ExecBook["BƯỚC 3C - CHỐT LỊCH ACID: BookingService (F3 Lock + Insert Table 3 + Async Email) -> Xóa pending_proposal"]
    ExecBook --> Step2

    AgentCheck -- "Agent hoàn tất văn bản trả lời" --> Step4["BƯỚC 4 - VALIDATE OUTPUT & LƯU DB: Bedrock Contextual Grounding (>=0.75) + Cấm bịa mã KLP-... nếu DB chưa commit + Lưu dòng ASSISTANT vào chat_messages"]
    Step4 --> Resp["Trả JSON cho UI: reply + citations[] + groundingCard + confirmedAppointment + trace[]"]
```

### 3.1. Chi Tiết Các Lớp Bảo Vệ Validate Input & Output
* **Input Validation:**
  1. `Zod`: Giới hạn `1..1000` ký tự, cắt bỏ ký tự điều khiển, rate-limit theo `user_id`.
  2. `XML Escaping`: Đổi `<` thành `&lt;` và `>` thành `&gt;` trước khi bọc vào `<customer_message>...</customer_message>`.
  3. `Bedrock Guardrail (INPUT)`: Tích hợp thẳng trên Agent chặn `PROMPT_ATTACK = HIGH` và `DENIED_TOPICS`.
* **Tool Parameter & Business Gate Validation:**
  1. Mọi tham số từ `RETURN_CONTROL` đều validate qua Zod Schema và kiểm tra `vehicle.customerId === currentUser.sub`.
  2. **Server-Side Confirmation Gate:** Bắt buộc `chat_sessions.turn_count > pending_proposal.proposalTurn` mới cho phép chạy `BookingService.createAppointment()`.
* **Output Validation:**
  1. `Bedrock Contextual Grounding`: Ngưỡng `0.75` chặn câu trả lời sai lệch so với đoạn `Service Guides` đã truy xuất.
  2. `DB-Backed Booking Proof`: Nếu biến `createdAppointment` trong lượt chạy hiện tại bằng `null`, bộ lọc đầu ra kiểm tra đảm bảo văn bản trả lời không tuyên bố đã chốt lịch hay chứa mã `KLP-...` ảo.

---

### 3.2. Chi Tiết Cơ Chế `Prompt Caching` Trong Kiến Trúc Unified Bedrock Agent

> **Sự khác biệt kỹ thuật quan trọng giữa `Converse API` rời và `InvokeAgentCommand`:**
> * Khi gọi lẻ `Converse API` (như phương án tách Mắt xích 1 trước đây), lập trình viên tự truyền thẻ `{ cachePoint: { type: 'default' } }` bằng tay trong mảng `system[]`.
> * Khi chuyển sang **100% Unified Bedrock Agent (`InvokeAgentCommand`)**, AWS Bedrock tự động biên dịch Prompt nội bộ (gồm `Agent Instructions` + `OpenAPI Action Group Schemas` + `Conversation Turns`). Với dòng **Claude 3.5 Haiku / Sonnet** và **Amazon Nova**, Bedrock hỗ trợ **Agent Prompt Caching** cho phần tiền tố tĩnh (`Static Prefix >= 1.024 tokens`, TTL `5 phút`).

Để tối đa hóa tỷ lệ **Cache Hit** ngay bên trong `Unified Bedrock Agent` (đặc biệt hiệu quả vì 1 câu hỏi của khách chạy lặp 2–3 vòng LLM cách nhau chỉ `0.5 giây`!), thiết kế tuân thủ **3 quy tắc bắt buộc**:

1. **Giữ `agent-instructions.txt` + `workshop-actions.openapi.yaml` Tĩnh Tuyệt Đối Ở Đầu (`~1.600 tokens`):**
   * Toàn bộ quy tắc điều phối 4 bước, danh mục mã chuẩn và mô tả 4 Tools được giữ cố định 100% ở phần đầu Prompt (vượt xa ngưỡng tối thiểu `1.024 tokens`).
2. **Đẩy Mọi Dữ Liệu Động Xuống Cuối (`promptSessionAttributes` — Không Làm Vỡ Cache):**
   * Các thông tin thay đổi theo từng khách hàng/thời điểm (`Today`, `CustomerVehicles`, `PreferredDealership`) tuyệt đối không sửa vào `agent-instructions`, mà truyền riêng qua `sessionState.promptSessionAttributes` để chúng luôn nằm **phía sau** vùng Prefix được cache!
   * **Hiệu quả thực tế:** Vòng LLM #1 (chọn tool RAG) ghi vào Cache (`cacheWriteInputTokens`), thì **Vòng LLM #2 (chọn tool Check Slot)**, **Vòng LLM #3 (viết câu trả lời)** và **Lượt chat 2 khách gõ *"OK chốt"*** đều ăn thẳng vào **Cache Read (`cacheReadInputTokens`)**!
3. **Đo Kiểm & Ghi Log Cache Telemetry Từ `orchestrationTrace`:**
   * Bật `enableTrace: true` khi gọi `InvokeAgentCommand`, NestJS trích xuất `trace.orchestrationTrace.modelInvocationOutput.metadata.usage` (`inputTokens`, `outputTokens`, `cacheWriteInputTokens`, `cacheReadInputTokens`) lưu vào cột `chat_messages.telemetry` để giám sát hiệu quả tiết kiệm chi phí.

---

## Phần 4: Thiết Lập Hạ Tầng AWS Bằng Terraform (`infra/terraform/`)

Toàn bộ hạ tầng AWS khởi tạo bằng 1 lệnh `terraform apply` (**\$0.00 chi phí duy trì khi không chat**):

```text
infra/terraform/
├── versions.tf              # Terraform >= 1.6, hashicorp/aws >= 5.70
├── variables.tf             # aws_region, agent_model_id (default Nova Pro / Haiku), embed_model_id, enable_agent_memory = false
├── s3_service_guides.tf     # S3 Bucket riêng tư + tự động upload 10 file docs/service-guides/SG-*.md
├── bedrock_guardrail.tf     # aws_bedrock_guardrail + version (PROMPT_ATTACK=HIGH, Denied Topics, Grounding=0.75, PII)
├── iam.tf                   # Execution Role cho Bedrock Agent & Least-Privilege Policy cho NestJS
├── bedrock_agent.tf         # aws_bedrockagent_agent (idle_session_ttl = 900s) + Action Group (RETURN_CONTROL) + Alias
├── schemas/
│   ├── agent-instructions.txt
│   └── workshop-actions.openapi.yaml
└── outputs.tf               # Xuất sẵn BEDROCK_AGENT_ID, BEDROCK_AGENT_ALIAS_ID, BEDROCK_GUARDRAIL_ID ra định dạng .env
```

---

## Phần 5: RESTful APIs & Chế Độ `MOCK` Offline Cho Máy Chấm Bài

* **Các REST Endpoints:**
  * `POST /api/v1/chat/messages`: Xử lý tin nhắn qua Unified Bedrock Agent (hoặc `MockChatOrchestrator` khi `CHAT_PROVIDER_MODE=MOCK`), lưu cả tin nhắn `USER` và `ASSISTANT` vào `chat_messages`.
  * `GET /api/v1/chat/sessions/active`: Tải phiên đang hoạt động kèm mảng `messages[]` và `pendingProposal` để khách bấm **F5 reload trang** vẫn giữ nguyên hội thoại.
  * `POST /api/v1/chat/sessions/new`: Đóng phiên hiện tại và tạo `bedrock_session_id` mới.
* **Chế độ `CHAT_PROVIDER_MODE=MOCK` (Mặc định cho Clean Machine Evaluation):**
  * Nạp đủ 10 file `SG-01..SG-10.md` vào `rag_document_chunks`, tìm kiếm bằng PostgreSQL Full-Text Search `ts_rank_cd` và gọi trực tiếp `AvailabilityService` / `BookingService` qua cùng `Confirmation Gate` — đảm bảo giám khảo không cần AWS Key vẫn kiểm thử xuyên suốt 100% tính năng!

---

## Phần 6: Tiêu Chí Nghiệm Thu Chặng F5 (`Acceptance Criteria`)

- [x] **AC1 — Validated Terraform IaC:** `terraform init -backend=false && terraform validate` trong `infra/terraform/` chạy thành công 100%, cấu hình đúng `custom_control = "RETURN_CONTROL"`, Guardrail và biến tùy chọn `enable_agent_memory = false`.
- [x] **AC2 — 10 `Service Guides` & Hybrid `pgvector` RAG:** Truy vấn *"xe đi 4 vạn km"* trả Top-1 là `SG-02` (`MAINT_MAJOR_40K`); *"lỗi sạc pin xe điện"* trả `SG-05` (`EV_HV_BATTERY_DIAG`); lọc `powertrain = 'EV'` loại bỏ gói thay dầu máy xăng `SG-01`.
- [x] **AC3 — Persistent Session & F5 Reload Continuity:** Tin nhắn cả 2 chiều, `citations`, `grounding_card` và `pending_proposal` được lưu đầy đủ trong `chat_sessions` & `chat_messages`; gọi `GET /chat/sessions/active` khôi phục nguyên vẹn lịch sử.
- [x] **AC4 — Input Escape & Guardrail Defense:** Ký tự `<`/`>` trong câu chat bị escape an toàn; câu lệnh tấn công Prompt Injection bị chặn và ghi log `SYSTEM_BLOCK`.
- [x] **AC5 — Two-Turn Confirmation Gate:** Lượt 1 chỉ đọc lịch trống và lưu `pending_proposal` (nếu Agent cố gọi `createConfirmedAppointment` ngay ở lượt 1 sẽ bị chặn trả `CONFIRMATION_REQUIRED`); Lượt 2 xác nhận mới ghi `CONFIRMED` (`AI_CHAT`) vào `appointments`.
- [x] **AC6 — Output Anti-Hallucination & `409` Recovery:** Cấm trả mã `KLP-...` ảo khi DB chưa commit; nếu gặp `409 Conflict` lúc chốt sẽ tự trả kèm 3 khung giờ trống thay thế gần nhất.
- [x] **AC7 — Out-of-Scope Policy Grounding (`SG-08`, `SG-09`):** Hỏi *"đồng sơn móp cửa"* hoặc *"độ pô"* trả hướng dẫn từ chối đặt tự động kèm `citations: ['SG-08']`, không tạo bản ghi `Appointment`.
- [x] **AC8 — Zero-Credential `MOCK` Parity:** Toàn bộ bộ test `AC2`–`AC7` chạy xanh trên máy trắng với `CHAT_PROVIDER_MODE=MOCK`.
