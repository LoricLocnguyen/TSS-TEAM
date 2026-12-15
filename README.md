# CLB AI Agent — Văn phòng 3D (Monorepo)

Cấu trúc monorepo:
- `packages/shared` (`@clb/shared`): 11 vai trò `AgentRole`, enums (`AgentStatus`, `StepStatus`, `ReactionType`), constants & payload types Socket.io.
- `apps/server` (`@clb/server`): Backend Core (NestJS + Prisma + PostgreSQL + Socket.io).
- `apps/web` (`@clb/web`): Frontend 3D / Web UI (Phần 4, 5, 6).
- `apps/content-bot` (`@clb/content-bot`): Telegram bot nhân viên Content (grammY + FreeLLMAPI local), bridge nội bộ qua `/api/bridge/say`.
- `backup/`: Script sao lưu PostgreSQL (`backup.sh`) + lịch trình (`BACKUP_SCHEDULE.md`).
- `docker-compose.yml`: PostgreSQL 16 cho môi trường local.

## Khởi động nhanh (mở máy ngày mới)

1. **Bật PostgreSQL** (Windows service):
   ```powershell
   net start postgresql-x64-17
   ```

2. **Chạy cả hệ thống (1 lệnh):**
   ```bash
   cd clb-ai-agent-office
   npm run dev:all
   ```
   - Server: http://localhost:3001/api
   - Web: http://localhost:5173
   - Bot: log "Bot Content dang chay (long-polling)..."

3. **Mở trình duyệt:** http://localhost:5173

## Cấu hình môi trường (.env)

File `.env` ở `apps/server/.env` (KHÔNG commit):
```env
# Server
PORT=3001
DATABASE_URL="postgresql://postgres:emyeuanh123@localhost:5432/clb_ai_office"
JWT_SECRET="..."
TELEGRAM_WEBHOOK_SECRET="..."
CORS_ORIGIN="*"
TELEGRAM_BOT_TOKEN="..."           # Bot @clb_ai_agent_bot (hệ thống)
BRIDGE_SECRET="..."                # Secret cho cầu nối nội bộ

# Content Bot
TELEGRAM_CONTENT_BOT_TOKEN="..."   # Bot @TSSLORIC_bot (nhân viên Content)
OWNER_CHAT_ID=...                  # Chat ID duy nhất được phục vụ
FREELLM_API_BASE=http://127.0.0.1:31415/v1
FREELLM_API_KEY=...
FREELLM_MODEL=nemotron-3-ultra-550b
```

Xem `.env.example` tại `apps/content-bot/.env.example` và `apps/server/.env.example` (nếu có).

## Các lệnh hữu ích

```bash
# Từ thư mục gốc clb-ai-agent-office
npm run dev:all          # Chạy server + web + content-bot đồng thời (concurrently)
npm run dev:server       # Chỉ server (watch mode)
npm run dev:web          # Chỉ web (Vite dev server)
npm run dev:content-bot  # Chỉ content-bot (node --watch)
npm run build            # Build shared + server + web
npm run test:server      # Test server (13/13 pass)
npm run prisma:generate  # Generate Prisma client
npm run prisma:migrate   # Migrate DB
```

## Backup PostgreSQL (tự động hàng ngày)

```bash
# Chạy thủ công
./backup/backup.sh

# Chạy backup + khôi phục thử
./backup/backup.sh --test-restore

# Xem hướng dẫn Task Scheduler (Windows)
cat backup/BACKUP_SCHEDULE.md
```

## Trạng thái hệ thống

- **Health public:** `GET /api/health` (status, timestamp, uptime)
- **Health detail (Director):** `GET /api/health/detail` (DB, Telegram, FreeLLMAPI, Backup, stats)
- **Admin panel:** Chỉ DIRECTOR, 5 tab (Agents, Guests, Pipelines, Stats, Backups)

## Ghi chú quan trọng

- `apps/content-bot/knowledge.md` hiện chứa mẫu nội dung shop cá kiểng (dự án cũ). **Chủ dự án phải thay bằng thông tin thực tế của CLB** trước khi production.
- Bot Content chỉ phục vụ `OWNER_CHAT_ID` (1 tài khoản Telegram).
- Lệnh "nhắn/nói/gửi ... vào công ty/văn phòng" → bridge nội bộ qua `/api/bridge/say` → hiển trên web dưới tên agent Content.
- Tắt bot (Ctrl+C trong terminal bot) → server + web vẫn chạy bình thường (concurrently --kill-others).
