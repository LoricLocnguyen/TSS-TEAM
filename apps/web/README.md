# CLB AI Agent Office — Frontend 3D (`apps/web`)

Frontend 3D văn phòng CLB AI Agent (Phần 4), xây dựng bằng React + Vite + TypeScript + Tailwind CSS + React Three Fiber + Drei + Zustand + Socket.io Client.

## Chạy ở môi trường dev

1. Đảm bảo backend (`apps/server`) đang chạy tại `http://localhost:3001`.
2. Kiểm tra `apps/web/.env` (mặc định `VITE_SERVER_URL=http://localhost:3001`).
3. Khởi động web dev server:
```bash
npm --workspace=apps/web run dev
```
Mặc định mở tại: `http://localhost:5173`

## Build production
```bash
npm --workspace=apps/web run build
```
