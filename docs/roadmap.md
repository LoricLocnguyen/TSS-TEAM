# Roadmap — TSS TEAM CLB AI Agent Office

Lộ trình mức cao. Không cam kết ngày cụ thể.

## Đã hoàn thành (Vòng 0–5)

- Vòng 0: bảo mật cơ bản, admin console, trạng thái 3D trực tiếp.
- Vòng 1A/1B: harness core, pipeline, kiểm chứng tách khỏi phản biện.
- Vòng 2: Kanban nội dung 8 cột, lịch tuần/tháng, ContentHub, change set, thông báo.
- Vòng 3: metrics, audit, backup, health check.
- Vòng 4A/4B: cổng duyệt khách, member/Giám đốc, tích hợp kênh BLOCKED theo thiết kế.
- Vòng 5A/5B: PWA/push BLOCKED khi chưa VAPID, Zalo BLOCKED, chép lời BLOCKED khi chưa model, Product Composite, Brand Kit, Video Kit, Blog SEO.

## Đang phát triển

- Rig animation cho mascot.
- CI build/test trên GitHub.
- Test joystick trên thiết bị thật.
- Domain thật cho Telegram Login.
- Bật VAPID/token/model thật để smoke test push/transcript/sync.

## Giới hạn hiện tại

- FreeLLMAPI có thể đang tắt → chép lời BLOCKED.
- 0/9 kênh tích hợp READY (thiếu token thật).
- Push chưa cấu hình VAPID → PWA push BLOCKED.
- BRAND_VOICE vẫn ở trạng thái chờ duyệt (không tự duyệt).
