# TSS TEAM v1.0.0 — CLB AI Agent Office

![Toàn cảnh văn phòng 3D TSS TEAM](docs/assets/hero-office.png)

**TSS TEAM** là văn phòng 3D cho CLB AI Agent: một không gian làm việc sống động, nơi 11 AI agent làm việc theo vai, được hướng dẫn bởi mascot **Cáo TSS**, gặp nhau trong **Phòng Cafe** và bàn giao công việc qua pipeline nhiệm vụ realtime.

## Tính năng chính

| Tính năng | Mô tả |
| :--- | :--- |
| 🤖 **11 AI agent** | Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance và Tech Lead — mỗi vai một bàn, tên và vị trí riêng. |
| 🦊 **Mascot Cáo TSS chạy tuần tra** | Mascot cáo TSS do Tran D Uyen Phuong thiết kế. Cáo chạy một vòng qua sảnh, cửa Cafe, khu thư giãn, phòng họp, khu bàn việc và dừng ở từng điểm để giới thiệu. |
| 🗺️ **Tour + FAQ theo quyền** | Tour 8 bước dẫn người mới đi một vòng văn phòng. FAQ 6 câu trả lời khác nhau cho guest / member / Giám đốc. |
| ☕ **Phòng Cafe + WASD/E/F** | Member tự đi bằng WASD, chạy nhanh bằng Shift, ngồi ghế và gọi cà phê bằng E, camera bám theo bằng F. |
| 🔴 **Realtime position** | Vị trí nhân vật đồng bộ qua Socket.io; guest xem mọi người di chuyển theo thời gian thực. |
| 🔐 **Guest / Member / Giám đốc** | Guest xem và tương tác giới hạn, member điều khiển nhân vật của mình, Giám đốc có thêm phần Quản trị. |
| 🔗 **Pipeline nhiệm vụ + Admin panel** | Dây chuyền bàn giao từng bước giữa các agent, có trạng thái, thông báo và lịch sử chuyển bước. Giám đốc quản lý agent, pipeline và thông báo hệ thống. |
| ✈️ **Content bot Telegram** | Bot Telegram đóng vai nhân viên Content, trả lời qua FreeLLMAPI local và gửi tin vào văn phòng qua Bridge API. |
| 🗂️ **Harness Vòng 2 — Kanban nội dung** | Kanban 8 cột, lịch tuần/tháng, ContentHub, thông báo, migrate nội dung legacy và change set gắn với thẻ ngay khi tạo. |
| ✅ **Kiểm chứng tách khỏi phản biện** | Harness verification của change set tách riêng khỏi Agent phản biện; Apply chỉ kiểm Harness verification và nêu lý do cụ thể khi bị chặn. |
| 🌗 **Ngày / đêm + reduced-motion** | Chuyển chế độ sáng/tối; tôn trọng `prefers-reduced-motion` — mascot dừng tuần tra khi người dùng bật giảm chuyển động. |

![Cận cảnh mascot Cáo TSS](docs/assets/mascot-guide.png)

## Đội ngũ TSS TEAM

TSS TEAM xây dựng văn phòng 3D cho CLB AI Agent: 11 AI agent, mascot Cáo TSS hướng dẫn, Phòng Cafe tương tác và pipeline nhiệm vụ realtime.

| Họ tên | Vai trò |
| :--- | :--- |
| Nguyễn Hồng Lộc | Chủ dự án / Product Lead / Full-stack Developer — văn phòng 3D, AI agent, tích hợp mascot, Phòng Cafe/WASD, backend, realtime. GitHub: https://github.com/LoricLocnguyen |
| Nhã Trân | Quản lý dự án — điều phối tiến độ và nhắc mốc hoàn thành cho cả đội. |
| Tran D Uyen Phuong | Mascot Designer / Editor / Content / Design — thiết kế mascot cáo TSS, biên tập nội dung và thiết kế truyền thông. |
| Bạch Kim Anh | Thư ký / Finance — giấy tờ, ghi chép, ngân sách và các khoản chi. |
| HưngThai | Support — hỗ trợ kỹ thuật, kiểm tra sản phẩm và xử lý lỗi khi vận hành. |

## Chạy local (tóm tắt)

Yêu cầu: Node.js LTS, PostgreSQL 16/17 và Redis chạy local. Chi tiết đầy đủ xem [README](https://github.com/LoricLocnguyen/TSS-TEAM#khởi-động-nhanh-windows).

```powershell
net start postgresql-x64-17
redis-cli ping          # phải ra PONG
npm install
Copy-Item apps/server/.env.example apps/server/.env
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
$env:PORT = "3001"
npm run dev:all
```

Mở http://localhost:5173 — không ghi secret hay mã đăng nhập nào trong release này.

## Kiểm chứng và giới hạn thật

- Build shared/server/web xanh; toàn bộ 57 test server pass (6 suites).
- Backend dùng FreeLLMAPI thật tại `http://127.0.0.1:31416/v1` (mặc định trong `.env.example`/code, không hardcode key); smoke test caption thật đã chạy.
- Telegram thật và kênh đăng còn **BLOCKED**: chưa có token bot/webhook nên hệ thống không tự đăng bài; kênh đăng thật chưa kết nối.
- Cần PostgreSQL và Redis chạy local (hoặc trên VPS); health detail báo `degraded` khi Telegram/backup chưa cấu hình.
- Telegram Login cần domain public có HTTPS thật; chạy `localhost` chỉ dùng được mã thành viên.
- Mascot chưa có rig xương, nên “chạy” được thực hiện bằng chuyển động transform toàn thân (di chuyển + xoay + nhún) dọc tuyến tuần tra.
- Ảnh nghiệm thu Harness Vòng 2 nằm ở `docs/screenshots/vong2-*.png`.
- Repo chưa công bố license; chưa có CI build tự động.

## Cảm ơn

Cảm ơn CLB AI Agent và mọi thành viên TSS TEAM đã góp công xây dựng văn phòng này. Nếu thấy hữu ích, hãy cho repo một star thật — star thật giúp dự án được nhiều người biết đến hơn. Cảm ơn bạn!
