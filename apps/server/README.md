# CLB AI Agent Office — Backend Core (`apps/server`)

Xương sống server NestJS + Prisma + PostgreSQL + Socket.io cho Văn phòng 3D CLB AI Agent (Phần 1).
Mọi tên vai trò, enum và sự kiện tuân thủ `00-tong-quan-va-hop-dong-chung.md`.

## 1. Cách chạy

### Bước 1: Bật PostgreSQL bằng Docker Compose (ở thư mục gốc monorepo)
```bash
docker compose up -d
```

### Bước 2: Cài dependencies & build `@clb/shared`
```bash
npm install
npm run build:shared
```

### Bước 3: Cấu hình biến môi trường
Kiểm tra `apps/server/.env` (đã tạo sẵn bản dev khớp `docker-compose.yml`, có thể copy từ `.env.example`).

### Bước 4: Generate Prisma Client, chạy Migration & Seed 11 Agent
```bash
npm run prisma:generate
npm --workspace=apps/server run prisma:migrate -- --name init
npm run prisma:seed
```

### Bước 5: Chạy server
```bash
npm run dev:server
```
Server chạy tại `http://localhost:3001/api`.

### Chạy test kiểm tra (không cần bật Postgres)
```bash
npm run test:server
```

---

## 2. REST API nền đã cài

- `GET /api/agents` — Trả danh sách 11 agent kèm trạng thái DB và tọa độ hiện tại từ `PositionStore` (RAM).
- `POST /api/auth/web-login` `{ memberCode }` — Xác thực mã thành viên, trả `{ token, agentId, agent }`.
  - Mã seed mẫu: `CLB-DIRECTOR`, `CLB-MARKETING`, `CLB-CONTENT`, `CLB-VIDEO-AUTO`, `CLB-EDITOR`, `CLB-DESIGNER`, `CLB-POSTING`, `CLB-SALES`, `CLB-SUPPORT`, `CLB-FINANCE`, `CLB-TECH-LEAD`.
- `GET /api/pipelines`, `GET /api/pipelines/:id` — Xem danh sách/chi tiết dây chuyền kèm các bước, agent phụ trách và log chuyển trạng thái.
- `POST /api/pipelines` `{ title, description?, steps: [{ title, assignedRole }] }` — Tạo dây chuyền mới (bước 1 `RUNNING`, các bước sau `PENDING`).
- `POST /api/pipelines/:id/steps/:stepId/report-done` `{ outputPayload? }` — (Header `Authorization: Bearer <token>`) Agent báo đã làm xong (`RUNNING → AWAITING_HUMAN`).
- `POST /api/pipelines/:id/steps/:stepId/complete` `{ outputPayload? }` — (Header `Authorization: Bearer <token>`) Người phụ trách hoặc Giám đốc xác nhận hoàn thành, ghi log qua `AWAITING_HUMAN → COMPLETED`, kích hoạt handoff + phát `pipeline:handoff`, `pipeline:update`, `system:notify`.
- `POST /api/pipelines/:id/steps/:stepId/reject` `{ reason }` — (Header `Authorization: Bearer <token>`) Trả bước về `AWAITING_HUMAN` kèm lý do, không handoff.
- `GET /api/pipelines/pending-notifications` — Danh sách thông báo chờ gửi cho Phần 3 (Telegram) và Phần 5 (Web).
- `POST /api/telegram/webhook` — Endpoint Webhook cho GrammY bot (Phần 3), kiểm tra header `x-telegram-bot-api-secret-token` khớp `TELEGRAM_WEBHOOK_SECRET`.

---

## 3. Hướng dẫn cài đặt & đăng ký Telegram Bot (Phần 3)

### Bước 1: Tạo bot qua @BotFather
1. Mở Telegram, nhắn cho `@BotFather` lệnh `/newbot`.
2. Đặt tên hiển thị (vd: `CLB AI Agent Office`) và username kết thúc bằng `bot` (vd: `clb_ai_office_bot`).
3. Copy `HTTP API token` mà `@BotFather` trả về.

### Bước 2: Điền biến môi trường vào `apps/server/.env`
```env
TELEGRAM_BOT_TOKEN="<token_tu_BotFather>"
TELEGRAM_WEBHOOK_SECRET="clb-telegram-webhook-secret-change-in-prod"
```
*(Tuyệt đối không hard-code token vào mã nguồn.)*

### Bước 3: Bật đường hầm HTTPS công khai trỏ về cổng 3001
Vì Telegram chỉ gọi webhook qua HTTPS công khai, bạn cần bật tunnel trỏ về `http://localhost:3001`:
- **Cách 1 (Cloudflare Tunnel — khuyên dùng, miễn phí không giới hạn phiên):**
  - Cài `cloudflared` (`winget install Cloudflare.cloudflared` hoặc tải tại Cloudflare).
  - Chạy lệnh:
    ```bash
    cloudflared tunnel --url http://localhost:3001
    ```
  - Lấy URL `https://xxxx.trycloudflare.com` vừa xuất hiện.
- **Cách 2 (ngrok):**
  ```bash
  ngrok http 3001
  ```
  - Lấy URL `https://xxxx.ngrok-free.app`.

### Bước 4: Đăng ký Webhook với Telegram
Khi server NestJS đã chạy tại cổng `3001` và tunnel đang mở, chạy lệnh:
```bash
npm --workspace=apps/server run telegram:set-webhook -- https://<dia-chi-tunnel-cua-ban>
```
Hoặc gọi trực tiếp qua `curl`:
```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<dia-chi-tunnel>/api/telegram/webhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
```

### Bước 5: Bộ lệnh Telegram hỗ trợ
- `/start` (hoặc `/start CLB-CONTENT`) — Gắn tài khoản Telegram với agent theo mã thành viên.
- `/status` — Xem trạng thái agent và bước nhiệm vụ đang giữ.
- `/task` — Xem chi tiết bước hiện tại và input từ bước trước.
- `/done [ghi chú/link]` — Báo hoàn thành bước hiện tại và kích hoạt handoff.
- `/busy`, `/break`, `/idle` — Đổi trạng thái agent realtime.
- `/move <bàn họp|bàn mình|khu nghỉ>` — Di chuyển agent trong văn phòng 3D.
- `/chat <vai trò|all> <nội dung>` — Nhắn tin qua agent (lưu DB + hiện bong bóng 3D + đẩy thông báo Telegram).
- `/help` — Danh sách lệnh.

---

## 4. Danh sách sự kiện Socket.io đã cài

### Rooms
- `room:agents` — Thành viên đăng nhập bằng JWT token (`handshake.auth.token`).
- `room:guests` — Khách tham quan (không token hoặc gửi `guest:join`).

### Client -> Server
- `agent:command` `{ agentId, type, payload }` (`type`: `MOVE | STATUS | CHAT | ACTION`):
  - Kiểm tra đúng chủ sở hữu agent; từ chối nếu là khách hoặc khác `agentId`.
  - `MOVE` giới hạn relay tối đa 20 lần/giây/agent, chỉ lưu trong `PositionStore` (RAM), **không** ghi PostgreSQL.
- `guest:join` `{ guestName? }` — Tham gia phòng khách.
- `guest:reaction` `{ reactionType, targetAgentId?, position? }` — Rate-limit tối đa **2 lần/giây/session**.
- `guest:comment` `{ guestName?, content }` — Rate-limit tối đa **2 lần/giây/session**, lọc từ thô tục cơ bản.

### Server -> Client
- `agent:update` `{ agentId, status, currentAction, position? }`
- `agent:action` `{ agentId, anim, text? }`
- `chat:message` `{ fromAgentId, toAgentId, content }`
- `guest:reaction` `{ reactionType, targetAgentId?, position }`
- `guest:comment` `{ guestName, content }`
- Helper sẵn cho Phần 2 & 3: `pipeline:update`, `pipeline:handoff`, `system:notify`.
