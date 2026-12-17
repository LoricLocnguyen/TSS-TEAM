<p align="center">
  <img src="docs/assets/hero-office.png" alt="Toàn cảnh văn phòng 3D TSS TEAM — CLB AI Agent Office" width="100%">
</p>

<h1 align="center">TSS TEAM — CLB AI Agent Office</h1>

<p align="center"><b>Văn phòng 3D sống động cho 11 AI agent, mascot Cáo TSS hướng dẫn, Phòng Cafe tương tác và pipeline nhiệm vụ realtime.</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/-React-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=three.js&logoColor=white" alt="Three.js">
  <img src="https://img.shields.io/badge/React%20Three%20Fiber-60A5FA?style=for-the-badge" alt="React Three Fiber">
  <img src="https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS">
  <img src="https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma">
  <img src="https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Socket.io-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.io">
  <img src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis">
  <img src="https://img.shields.io/badge/Telegram%20Bot-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram Bot">
</p>

> Repo này là **public để giới thiệu sản phẩm**. Không commit secret, token, mật khẩu, mã đăng nhập hay dữ liệu riêng. Xem thêm mục [Cấu hình môi trường](#cấu-hình-môi-trường) — mọi giá trị thật chỉ nằm trong file `.env` trên máy của bạn.

---

## Mục lục

- [Tính năng nổi bật](#tính-năng-nổi-bật)
- [Cáo TSS — hướng dẫn viên](#cáo-tss--hướng-dẫn-viên)
- [Phòng Cafe + WASD](#phòng-cafe--wasd)
- [Phân quyền: guest / member / Giám đốc](#phân-quyền-guest--member--giám-đốc)
- [Harness Vòng 2 — Kanban và lịch nội dung](#harness-vòng-2--kanban-và-lịch-nội-dung)
- [Harness Vòng 0–5 — Tổng quan](#harness-vòng-05--tổng-quan)
- [Kiến trúc hệ thống](#kiến-trúc-hệ-thống)
- [Cấu trúc monorepo](#cấu-trúc-monorepo)
- [11 vai agent](#11-vai-agent)
- [Khởi động nhanh (Windows)](#khởi-động-nhanh-windows)
- [Cấu hình môi trường](#cấu-hình-môi-trường)
- [Lệnh hữu ích](#lệnh-hữu-ích)
- [Trạng thái và giới hạn thật](#trạng-thái-và-giới-hạn-thật)
- [Đóng góp và phát triển tiếp](#đóng-góp-và-phát-triển-tiếp)
- [Đội ngũ TSS TEAM](#đội-ngũ-tss-team)
- [License](#license)

---

## Tính năng nổi bật

| Tính năng | Mô tả |
| :--- | :--- |
| 🏢 **Văn phòng 3D sống động** | Sảnh, khu bàn việc, phòng họp, khu thư giãn và Phòng Cafe trong một sàn 3D, chuyển ngày/đêm và camera tự do hoặc bám theo nhân vật. |
| 🤖 **11 AI agent theo vai** | Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance và Tech Lead — mỗi vai một bàn, tên và vị trí riêng. |
| 🦊 **Mascot Cáo TSS chạy tuần tra** | NPC hướng dẫn viên chạy qua các khu, dừng giới thiệu, có bong bóng thoại, tour 8 bước và FAQ theo quyền. |
| ☕ **Phòng Cafe + WASD/E/F** | Member tự đi bằng WASD, chạy nhanh bằng Shift, ngồi ghế và gọi cà phê bằng E, camera bám theo bằng F. |
| 🔴 **Realtime position** | Vị trí nhân vật đồng bộ realtime qua Socket.io; guest xem mọi người di chuyển theo thời gian thực. |
| 🔐 **Guest / Member / Giám đốc** | Guest xem và tương tác giới hạn, member điều khiển nhân vật của mình, Giám đốc có thêm phần Quản trị. |
| 🔗 **Pipeline nhiệm vụ** | Dây chuyền bàn giao từng bước giữa các agent, có trạng thái, thông báo và lịch sử chuyển bước. |
| 🛠️ **Admin panel** | Khu vực Quản trị cho Giám đốc: quản lý agent, pipeline và thông báo hệ thống. |
| ✈️ **Content bot Telegram** | Bot Telegram đóng vai nhân viên Content, trả lời qua FreeLLMAPI local và gửi tin vào văn phòng qua Bridge API. |
| 🗂️ **Harness Vòng 2 — Kanban nội dung** | Bảng Kanban 8 cột với lịch tuần/tháng, ContentHub theo thẻ, thông báo, migrate nội dung legacy và liên kết change set ngay khi tạo thẻ. |
| ✅ **Kiểm chứng tách khỏi phản biện** | Harness verification gắn với change set do Harness ghi; Agent phản biện chấm nội dung đề xuất và hiện thành khối riêng, không ghi đè trạng thái kiểm chứng. Apply chỉ kiểm Harness verification. |
| 🌗 **Ngày / đêm + reduced-motion** | Chuyển chế độ sáng/tối; tôn trọng `prefers-reduced-motion` — mascot dừng tuần tra khi người dùng bật giảm chuyển động. |

<p align="center">
  <img src="docs/assets/mascot-guide.png" alt="Cận cảnh mascot Cáo TSS với nhãn Hướng dẫn viên" width="48%">
  <img src="docs/assets/night-office.png" alt="Văn phòng TSS TEAM ban đêm" width="48%">
</p>

---

## Cáo TSS — hướng dẫn viên

Cáo TSS là mascot GLB của văn phòng (`apps/web/public/mascot/mascot-tss-guide.glb`, khoảng 1,55 MB). Mascot cáo TSS do Tran D Uyen Phuong thiết kế. Mascot chạy tuần tra một vòng qua sảnh, cửa Cafe, khu thư giãn, phòng họp, khu bàn việc của 11 agent và đường hành lang phía Đông, rồi dừng ở từng điểm để giới thiệu.

- Mở hộp thoại bằng cách **click vào mascot** hoặc nhấn **E** khi ở gần.
- **Tour 8 bước** dẫn người mới đi một vòng văn phòng; nhấn phím `Esc` để thoát bất kỳ lúc nào.
- **FAQ 6 câu hỏi nhanh** trả lời theo quyền: guest nhận hướng dẫn chế độ khách, member nhận hướng dẫn WASD/E/F, Giám đốc thấy thêm mục Quản trị ở câu liên quan.
- Mascot tôn trọng `prefers-reduced-motion`, tự dừng khi hộp thoại mở, khi bị người chơi chắn đường hoặc khi vừa đóng hộp thoại — không teleport.

<p align="center">
  <img src="docs/assets/mascot-tour.png" alt="Hộp thoại Cáo TSS với tour 8 bước và 6 câu hỏi nhanh theo quyền member" width="85%">
</p>

---

## Phòng Cafe + WASD

Phòng Cafe là khu thư giãn cạnh sảnh: ghế ngồi, quầy gọi đồ, nhạc cafe qua jukebox và khung chụp ảnh lưu niệm.

| Phím | Hành động |
| :--- | :--- |
| `W A S D` | Di chuyển nhân vật |
| `Shift` | Chạy nhanh |
| `E` | Ngồi ghế / gọi cà phê khi ở gần ghế hoặc quầy |
| `Q` | Mở vòng biểu cảm |
| `F` | Camera bám theo nhân vật |

Guest không tự di chuyển được nhân vật nhưng vẫn xem realtime mọi người đi lại, ngồi và gọi đồ trong Cafe. Mascot cũng có collider động: người chơi và mascot không xuyên qua nhau, kể cả khi mascot đang chạy tuần tra.

<p align="center">
  <img src="docs/assets/cafe-wasd.png" alt="Phòng Cafe với nhân vật đang ngồi tại quầy, gợi ý WASD/E/F" width="85%">
</p>

---

## Phân quyền: guest / member / Giám đốc

| Quyền | Xem văn phòng 3D | Tự di chuyển (WASD) | Ngồi / gọi cà phê (E) | Pipeline & nhiệm vụ | Quản trị |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Guest** (khách tham quan) | ✅ | ❌ | ❌ | Xem các tab giới thiệu | ❌ |
| **Member** (thành viên) | ✅ | ✅ | ✅ | Nhận và xử lý bước của mình | ❌ |
| **Giám đốc** | ✅ | ✅ | ✅ | Toàn bộ pipeline | ✅ |

FAQ của Cáo TSS cũng phân vai đúng ba mức quyền này: cùng một câu hỏi, guest / member / Giám đốc nhận câu trả lời khác nhau.

<p align="center">
  <img src="docs/assets/pipeline-admin.png" alt="Panel Giám đốc với các tab Nhiệm vụ, Dây chuyền, Chat, Báo và Quản trị" width="85%">
</p>

<p align="center">
  <img src="docs/assets/mobile-or-guest.png" alt="Chế độ khách tham quan với panel Cáo TSS và bản đồ văn phòng" width="85%">
</p>

---

## Harness Vòng 2 — Kanban và lịch nội dung

Harness Vòng 2 bổ sung lớp quản trị nội dung cho Giám đốc và nhân viên Content: Kanban nội dung, lịch tuần/tháng, chi tiết thẻ kèm change set, Agent phản biện, AI đề xuất caption qua Harness, duyệt hàng loạt, thông báo và migrate nội dung legacy.

- **Change set gắn với thẻ ngay khi tạo** và có thể xem trước/sau, duyệt, áp dụng, hoàn tác.
- **Agent phản biện** chấm nội dung đề xuất trong change set chờ duyệt/đã duyệt chưa áp dụng; thiếu `BRAND_VOICE` chỉ là WARNING, còn chính sách kênh, secret, bịa giá/số liệu và prompt injection vẫn chặn thật.
- **Apply** chỉ kiểm Harness verification của change set; nếu bị chặn, giao diện nêu lý do cụ thể.

---

## Harness Vòng 0–5 — Tổng quan

Harness là lớp quản trị nội dung và nhiệm vụ của văn phòng, phát triển qua 6 vòng:

| Vòng | Trọng tâm |
| :--- | :--- |
| 0 | Bảo mật cơ bản, admin console, trạng thái 3D trực tiếp. |
| 1A/1B | Harness core, pipeline, kiểm chứng tách khỏi phản biện. |
| 2 | Kanban nội dung 8 cột, lịch tuần/tháng, ContentHub, change set, thông báo. |
| 3 | Metrics, audit, backup, health check. |
| 4A/4B | Cổng duyệt khách, member/Giám đốc, tích hợp kênh BLOCKED theo thiết kế. |
| 5A/5B | PWA/push BLOCKED khi chưa VAPID, Zalo BLOCKED, chép lời BLOCKED khi chưa model, Product Composite, Brand Kit, Video Kit, Blog SEO. |

Trạng thái thật: BRAND_VOICE vẫn ở trạng thái chờ duyệt; 0/9 kênh tích hợp READY (thiếu token thật); push chưa cấu hình VAPID; FreeLLMAPI có thể đang tắt → chép lời BLOCKED. Các mục BLOCKED chỉ bật khi cấu hình thật sẵn sàng.

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
    subgraph Client["Trình duyệt"]
        WEB["Web 3D<br/>React + Three.js"]
    end
    subgraph Server["NestJS Server :3001"]
        API["REST API + Socket.io gateway"]
        BRIDGE["Bridge API<br/>/api/bridge/say"]
    end
    subgraph Data["Dữ liệu"]
        PG[("PostgreSQL<br/>Prisma")]
        RD[("Redis<br/>vị trí realtime")]
    end
    subgraph Bot["Telegram"]
        CBOT["Content Bot<br/>grammY"]
        LLM["FreeLLMAPI local<br/>OpenAI-compatible"]
    end
    WEB -->|"REST + Socket.io"| API
    API --> PG
    API --> RD
    CBOT -->|"tin nhắn đã soạn"| BRIDGE
    BRIDGE --> API
    CBOT --> LLM
```

- **Web ↔ Server**: `apps/web` gọi REST và Socket.io tới `apps/server` (cổng local `3001`); web chạy ở cổng `5173` khi dev.
- **Server ↔ dữ liệu**: NestJS dùng Prisma/PostgreSQL cho dữ liệu bền vững và Redis cho vị trí realtime (cổng `6379`).
- **Content Bot → Bridge API → Web**: bot Telegram soạn tin bằng FreeLLMAPI local rồi gửi vào văn phòng qua Bridge API; server phát lại cho web qua Socket.io.
- Chi tiết route, socket event và schema nằm trong `apps/server/src` và `packages/shared/src`.

---

## Cấu trúc monorepo

```text
.
├── apps/
│   ├── web/              # Frontend 3D (React + Vite + React Three Fiber)
│   ├── server/           # Backend NestJS + Prisma + Socket.io
│   └── content-bot/      # Bot Telegram nhân viên Content (grammY)
├── packages/
│   └── shared/           # @clb/shared — roles, enums, socket payload types
├── backup/               # Script sao lưu PostgreSQL + lịch Task Scheduler
├── docs/
│   └── assets/           # Ảnh README và social preview
├── docker-compose.yml    # PostgreSQL 16 cho local
└── package.json          # npm workspaces: scripts dev/build/test ở gốc repo
```

---

## 11 vai agent

Lấy trực tiếp từ `packages/shared/src/roles.ts` (không có tên người thật):

| # | Vai | Nhiệm vụ chính trong văn phòng |
| :--- | :--- | :--- |
| 1 | **Giám đốc** (`DIRECTOR`) | Điều hành chung, duyệt bước cuối pipeline, toàn quyền Quản trị. |
| 2 | **Marketing** | Lên ý tưởng và góc nhìn thị trường cho chiến dịch. |
| 3 | **Content** | Viết nội dung; chat qua bot Telegram vào văn phòng. |
| 4 | **Video Auto** | Sản xuất video tự động theo kịch bản được giao. |
| 5 | **Editor** | Dựng và hoàn thiện video trước khi bàn giao. |
| 6 | **Designer** | Thiết kế hình ảnh, thumbnail và tài liệu visual. |
| 7 | **Posting** | Đăng bài và phân phối nội dung lên các kênh. |
| 8 | **Sales** | Chốt khách hàng và theo dõi cơ hội bán hàng. |
| 9 | **Support** | Hỗ trợ thành viên và khách tham quan trong văn phòng. |
| 10 | **Finance** | Theo dõi ngân sách, chi phí và dòng tiền. |
| 11 | **Tech Lead** | Phụ trách kỹ thuật, review và hạ tầng hệ thống. |

Mỗi vai có một bàn làm việc cố định trong khu bàn việc và trạng thái riêng (`IDLE`, `BUSY`, `BREAK`, `OFFLINE`).

---

## Khởi động nhanh (Windows)

Yêu cầu: Node.js LTS, PostgreSQL 16/17 và Redis chạy local. Lệnh dưới đây đã đối chiếu với `package.json` thật ở gốc repo và trong từng app.

1. **Bật PostgreSQL** (Windows service):

   ```powershell
   net start postgresql-x64-17
   ```

2. **Bật Redis trước**, rồi kiểm tra phải ra `PONG`:

   ```powershell
   redis-cli ping
   # PONG
   ```

3. **Cài dependencies** (chạy ở thư mục gốc repo):

   ```powershell
   cd clb-ai-agent-office
   npm install
   ```

4. **Tạo `.env` từ `.env.example`**, tự điền secret local của bạn — **không commit `.env`**:

   ```powershell
   Copy-Item apps/server/.env.example apps/server/.env
   Copy-Item apps/content-bot/.env.example apps/content-bot/.env
   Copy-Item apps/web/.env.example apps/web/.env
   ```

5. **Chạy migration và seed** nếu cơ sở dữ liệu chưa có bảng/dữ liệu mẫu:

   ```powershell
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```

6. **Chạy cả hệ thống** với server ở cổng `3001`. Trên **PowerShell**, đặt biến môi trường cho phiên hiện tại rồi chạy:

   ```powershell
   $env:PORT = "3001"
   npm run dev:all
   ```

   Trên **CMD**:

   ```bat
   set PORT=3001
   npm run dev:all
   ```

7. **Mở trình duyệt**:

   - Văn phòng: <http://localhost:5173>
   - Chế độ khách tham quan: <http://localhost:5173/?visit=clb>

> `npm run dev:all` chạy đồng thời server (`apps/server`), web (`apps/web`) và content-bot (`apps/content-bot`) bằng `concurrently`.

---

## Cấu hình môi trường

Chỉ liệt kê **tên biến và ý nghĩa**. Giá trị mẫu luôn là placeholder an toàn; tuyệt đối không dán secret thật vào repo.

### `apps/server/.env`

| Biến | Ý nghĩa |
| :--- | :--- |
| `PORT` | Cổng của NestJS server (mặc định `3001`). |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL, chứa mật khẩu DB — chỉ điền local. |
| `JWT_SECRET` | Secret ký token đăng nhập member/Giám đốc. |
| `TELEGRAM_BOT_TOKEN` | Token bot hệ thống từ @BotFather. |
| `TELEGRAM_WEBHOOK_SECRET` | Secret kiểm tra webhook Telegram gửi vào server. |
| `CORS_ORIGIN` | Nguồn gốc được phép gọi API từ trình duyệt (dev thường để `*`). |

### `apps/content-bot/.env`

| Biến | Ý nghĩa |
| :--- | :--- |
| `TELEGRAM_CONTENT_BOT_TOKEN` | Token bot Content từ @BotFather. |
| `OWNER_CHAT_ID` | Chat ID duy nhất bot phục vụ — thông tin riêng, không chia sẻ. |
| `FREELLM_API_BASE` | Địa chỉ FreeLLMAPI local (OpenAI-compatible), mặc định `http://127.0.0.1:31416/v1`. |
| `FREELLM_API_KEY` | API key FreeLLMAPI local của bạn. |
| `FREELLM_MODEL` | Tên model FreeLLMAPI muốn dùng. |
| `OFFICE_BRIDGE_URL` | Địa chỉ Bridge API của office server. |
| `BRIDGE_SECRET` | Secret chung giữa content-bot và office server — chỉ điền local, hai phía phải khớp nhau. |

### `apps/web/.env`

| Biến | Ý nghĩa |
| :--- | :--- |
| `VITE_SERVER_URL` | Địa chỉ server cho web (mặc định `http://localhost:3001`). |

Mẫu an toàn:

```env
JWT_SECRET=your_jwt_secret_here
TELEGRAM_BOT_TOKEN=your_token_here
BRIDGE_SECRET=your_bridge_secret_here
DATABASE_URL="postgresql://user:your_password_here@localhost:5432/clb_ai_office"
```

---

## Lệnh hữu ích

Chạy ở thư mục gốc repo:

```bash
npm run dev:all          # server + web + content-bot đồng thời
npm run dev:server       # chỉ server (NestJS watch mode)
npm run dev:web          # chỉ web (Vite dev server :5173)
npm run dev:content-bot  # chỉ content-bot (node --watch)

npm run build            # build shared + server + web
npm run build:shared     # chỉ packages/shared
npm run build:server     # chỉ apps/server
npm run build:web        # chỉ apps/web

npm run test:server      # Jest server — hiện tại 57/57 test pass (6 suites)

npm run prisma:generate  # sinh Prisma client
npm run prisma:migrate   # chạy migration (prisma migrate dev)
npm run prisma:seed      # seed dữ liệu mẫu
```

Sao lưu PostgreSQL (script thật trong `backup/backup.sh`):

```bash
./backup/backup.sh              # sao lưu thủ công
./backup/backup.sh --test-restore
# Lịch tự động trên Windows: xem backup/BACKUP_SCHEDULE.md
```

---

## Trạng thái và giới hạn thật

- **Trạng thái Harness**: Vòng 0–5 đã triển khai; build shared/server/web xanh, toàn bộ 121 test server pass (12 suites). BRAND_VOICE vẫn chờ duyệt; push/Zalo/transcriber BLOCKED theo thiết kế khi chưa cấu hình thật.
- **Model thật đã smoke test**: backend dùng FreeLLMAPI thật tại `http://127.0.0.1:31416/v1` (mặc định trong `.env.example`/code, không hardcode key); smoke test caption thật chạy được. Không có key mặc định trong repo.
- **Telegram thật và kênh đăng còn BLOCKED**: chưa cấu hình token bot/webhook và chưa kết nối kênh đăng thật, nên hệ thống chỉ ghi nhận thủ công và không tự đăng bài. Health detail báo `degraded` (database, Redis, FreeLLMAPI up; Telegram/backup down) — đây là trạng thái thật.
- **Health có thể `unhealthy`**: endpoint health kiểm tra đồng thời database, Telegram webhook, FreeLLMAPI và backup. Chưa cấu hình webhook/FreeLLMAPI/backup thì health báo `unhealthy` dù văn phòng vẫn chạy — đây là trạng thái thật, không phải lỗi che giấu.
- **Telegram Login cần domain thật**: đăng nhập qua Telegram yêu cầu domain public có HTTPS; chạy `localhost` chỉ dùng được mã thành viên.
- **Mascot chưa có rig**: GLB của Cáo TSS chưa có animation xương, nên “chạy” được thực hiện bằng chuyển động transform toàn thân (di chuyển + xoay + nhún) dọc tuyến tuần tra.
- **Joystick mobile**: giao diện hẹp/guest đã có ảnh chụp thật ở trên, nhưng joystick cảm ứng cần test trên điện thoại thật trước khi khẳng định dùng tốt.
- **Không có CI/license trong repo**: repo chưa có workflow build tự động và chưa công bố license (xem mục dưới).

---

## Đóng góp và phát triển tiếp

1. Mở **Issue** mô tả vấn đề hoặc ý tưởng; với lỗi giao diện, đính kèm ảnh chụp màn hình (che thông tin nhạy cảm).
2. **Không bao giờ commit** `.env`, token, mật khẩu, mã đăng nhập, `OWNER_CHAT_ID` hay file backup dữ liệu. Nếu lỡ commit secret, phải thu hồi/đổi secret ngay và báo cho chủ repo.
3. Trước khi mở **Pull Request**: chạy `npm run build:shared`, build server, build web và `npm run test:server`; PR phải xanh cả build lẫn test.
4. Giữ thay đổi nhỏ, đúng một mục tiêu mỗi PR (mascot, cafe/WASD, UI/panel…).

Hướng phát triển tiếp: rig animation cho mascot, CI build/test trên GitHub, test joystick trên thiết bị thật và domain thật cho Telegram Login.

⭐ Nếu bạn thấy dự án hữu ích, hãy **Star** repo này để ủng hộ TSS TEAM: https://github.com/LoricLocnguyen/TSS-TEAM

---

## Đội ngũ TSS TEAM

TSS TEAM xây dựng văn phòng 3D cho CLB AI Agent: 11 AI agent, mascot Cáo TSS hướng dẫn, Phòng Cafe tương tác và pipeline nhiệm vụ realtime.

| Avatar | Họ tên | Vai trò | GitHub |
| :---: | :--- | :--- | :--- |
| [<img src="https://github.com/LoricLocnguyen.png?size=120" alt="Avatar Nguyễn Hồng Lộc" width="60" height="60">](https://github.com/LoricLocnguyen) | [Nguyễn Hồng Lộc](https://github.com/LoricLocnguyen) — Chủ dự án, chịu trách nhiệm chính | Chủ dự án / Product Lead / Full-stack Developer: xây dựng toàn bộ sản phẩm văn phòng 3D, AI agent, tích hợp mascot Cáo TSS vào hệ thống, Phòng Cafe/WASD, backend, realtime và tích hợp hệ thống. | [@LoricLocnguyen](https://github.com/LoricLocnguyen) |
| <img src="docs/assets/team/nha-tran.svg" alt="Ảnh chữ cái NT của Nhã Trân" width="60" height="60"> | Nhã Trân | Quản lý dự án: điều phối tiến độ, theo dõi công việc và nhắc mốc hoàn thành cho cả đội. | Chưa cung cấp username |
| <img src="docs/assets/mascot-guide.png" alt="Mascot Cáo TSS của Tran D Uyen Phuong" width="60" height="60"> | Tran D Uyen Phuong | Mascot Designer / Editor / Content / Design: thiết kế mascot cáo TSS, biên tập nội dung, bài đăng, hình ảnh và thiết kế truyền thông cho dự án. | Chưa cung cấp username |
| <img src="docs/assets/team/bach-kim-anh.svg" alt="Ảnh chữ cái KA của Bạch Kim Anh" width="60" height="60"> | Bạch Kim Anh | Thư ký / Finance: quản lý giấy tờ, ghi chép, ngân sách và các khoản chi của đội. | Chưa cung cấp username |
| <img src="docs/assets/team/hungthai.svg" alt="Ảnh chữ cái HT của HưngThai" width="60" height="60"> | HưngThai | Support: hỗ trợ kỹ thuật, kiểm tra sản phẩm, xử lý lỗi và hỗ trợ thành viên khi vận hành. | Chưa cung cấp username |

> Chỉ Nguyễn Hồng Lộc có link GitHub tại thời điểm này. Các thành viên còn lại dùng avatar chữ cái đầu hoặc mascot Cáo TSS; username GitHub sẽ bổ sung khi thành viên cung cấp. Không dùng ảnh cá nhân hay link suy đoán khi chưa được phép.

---

## License

License view-only. Xem file [LICENSE.md](LICENSE.md): chỉ xem, không sao chép/phân phối/sửa đổi mà không có văn bản cho phép.

---

<p align="center"><b>TSS TEAM — CLB AI Agent</b></p>
