# Hướng Dẫn Đặt Lịch Sao Lưu Tự Động (Windows Task Scheduler)

## 1. Chuẩn Bị

### Đường dẫn script backup
```
C:\Users\Thamistore\AppData\Roaming\dev.viberia.desktop\projects\AL-AGENT\clb-ai-agent-office\backup\backup.sh
```

### PostgreSQL bin path (đã có sẵn)
```
C:\Program Files\PostgreSQL\17\bin
```

## 2. Tạo File Batch Wrapper (backup.bat)

Tạo file `C:\Users\Thamistore\AppData\Roaming\dev.viberia.desktop\projects\AL-AGENT\clb-ai-agent-office\backup\backup.bat`:

```bat
@echo off
REM Wrapper để chạy backup.sh trên Windows với Git Bash
SET PATH=C:\Program Files\PostgreSQL\17\bin;%PATH%
SET BACKUP_DIR=C:\Users\Thamistore\AppData\Roaming\dev.viberia.desktop\projects\AL-AGENT\clb-ai-agent-office\backups

"C:\Program Files\Git\bin\bash.exe" -c "cd /c/Users/Thamistore/AppData/Roaming/dev.viberia.desktop/projects/AL-AGENT/clb-ai-agent-office && ./backup/backup.sh"
```

> **Lưu ý:** Điều chỉnh đường dẫn Git Bash nếu khác (`C:\Program Files\Git\bin\bash.exe` hoặc `C:\Program Files (x86)\Git\bin\bash.exe`)

## 3. Tạo Task Trong Task Scheduler

### Mở Task Scheduler
1. Nhấn `Win + R`, gõ `taskschd.msc`, Enter
2. Hoặc tìm "Task Scheduler" trong Start Menu

### Tạo Basic Task
1. Bên phải chọn **Create Basic Task...**
2. **Name:** `CLB AI Agent Office - Daily Backup`
3. **Description:** `Sao lưu PostgreSQL hàng ngày lúc 02:00 sáng, giữ 7 ngày`
4. Next → **Daily** → Next
5. **Start:** chọn ngày hôm nay, **Time:** `02:00:00` (giờ ít người dùng)
6. **Recur every:** `1 days` → Next
7. **Action:** `Start a program` → Next
8. **Program/script:** `C:\Program Files\Git\bin\bash.exe`
9. **Add arguments:** 
   ```
   -c "cd /c/Users/Thamistore/AppData/Roaming/dev.viberia.desktop/projects/AL-AGENT/clb-ai-agent-office && PATH=/c/Program\ Files/PostgreSQL/17/bin:\$PATH ./backup/backup.sh"
   ```
10. **Start in:** `C:\Users\Thamistore\AppData\Roaming\dev.viberia.desktop\projects\AL-AGENT\clb-ai-agent-office`
11. Next → Finish

### Cấu Hình Nâng Cao (Right-click task → Properties)
- **General tab:**
  - ✅ Run whether user is logged on or not
  - ✅ Run with highest privileges
  - Configure for: Windows 10/11
- **Conditions tab:**
  - ✅ Start only if network available
  - ❌ Start only if on AC power (bỏ tick cho server)
- **Settings tab:**
  - ✅ Allow task to be run on demand
  - ✅ Stop if runs longer than: `30 minutes`
  - ✅ If running, do not start new instance

## 4. Kiểm Tra Task
```cmd
REM Chạy thủ công để test
schtasks /Run /TN "CLB AI Agent Office - Daily Backup"

REM Xem lịch sử
schtasks /Query /TN "CLB AI Agent Office - Daily Backup" /V /FO LIST
```

## 5. Xem Log Backup
Backup ghi ra thư mục:
```
C:\Users\Thamistore\AppData\Roaming\dev.viberia.desktop\projects\AL-AGENT\clb-ai-agent-office\backups\YYYYMMDD\
```
Ví dụ: `C:\Users\Thamistore\AppData\Roaming\dev.viberia.desktop\projects\AL-AGENT\clb-ai-agent-office\backups\20261208\`

File backup có dạng:
```
clb-backup-YYYYMMDD-HHMMSS-{Agent_11_MemberCode_11_TaskPipeline_6_TaskStep_19_StepTransitionLog_49_PendingNotification_22_ChatMessage_36_GuestInteraction_37}.sql.gz
```

## 6. Khôi Phục Thử (Manual)
```cmd
REM Chạy backup với flag test-restore
"C:\Program Files\Git\bin\bash.exe" -c "cd /c/Users/Thamistore/AppData/Roaming/dev.viberia.desktop/projects/AL-AGENT/clb-ai-agent-office && PATH=/c/Program\ Files/PostgreSQL/17/bin:\$PATH ./backup/backup.sh --test-restore"
```

## 7. Lưu Ý Quan Trọng
- Đảm bảo service PostgreSQL đang chạy (Services.msc → postgresql-x64-17)
- Task Scheduler cần tài khoản có quyền đăng nhập batch job
- Kiểm tra định kỳ thư mục backup không bị đầy ổ cứng
- Health check endpoint: `GET /api/health/detail` (cần token DIRECTOR) sẽ báo `backup: {status: "up", latestBackup: "..."}` nếu có backup < 48h