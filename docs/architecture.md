# Kiến trúc mức cao — TSS TEAM CLB AI Agent Office

Tài liệu này mô tả kiến trúc tổng quan. Không chứa mã nguồn, prompt nội bộ hay dữ liệu thật.

## Tổng quan

- **Frontend:** React + TypeScript + Three.js (React Three Fiber) render văn phòng 3D, HUD, panel thành viên/Giám đốc, cổng duyệt khách.
- **Backend:** NestJS + TypeScript, Prisma + PostgreSQL, Redis, Socket.io realtime, Telegram bot bridge.
- **Shared:** package dùng chung kiểu dữ liệu và hằng số.
- **Tích hợp:** FreeLLMAPI (OpenAI-compatible) cho AI; Telegram bot cho content; webhook bridge vào văn phòng.

## Thành phần chính

- **Văn phòng 3D:** sảnh, khu bàn việc, phòng họp, khu thư giãn, Phòng Cafe.
- **11 AI agent theo vai:** Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance, Tech Lead.
- **Mascot Cáo TSS:** NPC hướng dẫn viên, tour 8 bước, FAQ theo quyền.
- **Pipeline nhiệm vụ:** dây chuyền bàn giao giữa các agent, có trạng thái và lịch sử.
- **Harness:** quản lý nội dung, Kanban, lịch, kiểm chứng tách khỏi phản biện, change set, audit.
- **Phân quyền:** guest / member / Giám đốc.

## Dữ liệu và bảo mật

- Giá trị thật (token, mật khẩu, mã đăng nhập, URL DB) chỉ nằm trong file `.env` trên máy cá nhân; repo public không chứa secret.
- PWA/push, Zalo, chép lời và tích hợp kênh có trạng thái BLOCKED cho đến khi cấu hình thật được bật.

## Ghi chú

Repo public chỉ dùng để giới thiệu. Mã nguồn đầy đủ nằm ở repo private.
