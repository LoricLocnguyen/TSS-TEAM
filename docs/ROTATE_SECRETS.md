# Quy trình rotate mã thành viên và JWT_SECRET (không in secret)

Tài liệu này hướng dẫn Giám đốc thay mã thành viên và khóa JWT khi nghi mã cũ đã lộ.
Không dán mã mới hay secret vào chat, báo cáo, issue, commit hay file `.env.example`.

## 1. Rotate toàn bộ mã thành viên (khuyên dùng sau Vòng 0)

Mã thành viên mặc định cũ (`CLB-*`) đã bị bỏ khỏi code nhưng vẫn có thể còn trong
database local hoặc lịch sử repo public. Cách xử lý:

1. Đăng nhập web bằng quyền Giám đốc (mã hiện tại của Giám đốc).
2. Mở **Quản trị → Nhân viên (11 vai trò)**.
3. Bấm **“Rotate toàn bộ mã”** và xác nhận.
   - Backend xóa toàn bộ mã cũ và sinh mã ngẫu nhiên mới cho cả 11 agent trong một transaction.
   - Mã cũ đăng nhập thất bại ngay lập tức (HTTP 401).
   - Mã mới chỉ hiển thị **một lần** trong hộp thoại cho Giám đốc; không ghi vào log,
     audit, chat hay báo cáo.
   - Audit ghi `member_code.rotate_all` (chỉ số lượng và danh sách vai trò, không có mã).
4. Giám đốc gửi mã mới cho từng thành viên qua kênh riêng. Mỗi mã chỉ dùng một lần để đăng nhập.
5. Có thể cấp lại mã riêng từng vai trò bằng nút **“Mã mới”**; thao tác này cũng ghi audit
   `member_code.rotate` và không ghi mã.

Lưu ý: JWT đã cấp trước đó vẫn còn hiệu lực tới khi hết hạn (7 ngày) cho tới khi
rotate `JWT_SECRET` (mục 2). Muốn thu hồi mọi phiên ngay, làm mục 2 sau khi rotate mã.

## 2. Rotate JWT_SECRET nếu từng dùng mặc định/yếu

1. Tạo secret mới dài tối thiểu 32 ký tự ngẫu nhiên, ví dụ chạy lệnh sau **tại máy local**
   (không dán kết quả vào chat/commit):
   - Git Bash: `openssl rand -hex 32`
   - PowerShell: `-join ((48..57)+(65..70)+(97..102) | Get-Random -Count 64 | % {[char]$_})`
2. Mở `apps/server/.env` (file này đã nằm trong `.gitignore`, không commit), thay dòng
   `JWT_SECRET=...` bằng giá trị mới. Không sửa `.env.example`.
3. Khởi động lại backend. Production thiếu secret mạnh sẽ từ chối khởi động (fail-fast).
4. Tất cả người dùng phải đăng nhập lại bằng mã thành viên mới. Token cũ bị từ chối (401).
5. Kiểm tra file `.env` không bị stage: `git status --short` không được có `.env`.

## 3. Kiểm tra sau rotate

- Mã cũ: `401 Mã thành viên không hợp lệ`.
- Mã mới: đăng nhập thành công.
- Audit log (Quản trị → Harness → Audit hoặc `/api/harness/audit-logs`) có
  `member_code.rotate_all` / `member_code.rotate`, không chứa mã thành viên.
- Không có mã hay secret trong log terminal, log server, trace, hay báo cáo.
