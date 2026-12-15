import { COLLIDERS, FLOOR } from './officeLayout';
import { MASCOT_COLLIDER_HALF } from './mascot';
import { mascotRuntimePose } from '../stores/mascotStore';

/**
 * Tham số di chuyển tay (WASD) cho nhân vật của thành viên đang đăng nhập.
 *
 * Đơn vị: mét và giây (cùng hệ với officeLayout.ts).
 * Va chạm dùng lại danh sách collider AABB khai báo ở Phần 1.
 */

/** Bán kính thân nhân vật (capsule đơn giản: hình tròn trên mặt phẳng XZ). */
export const PLAYER_RADIUS = 0.5;

/**
 * Chặn người chơi bằng thân mascot đang tuần tra (collider động, không nằm trong
 * danh sách tĩnh vì mascot di chuyển). Vòng tròn bán kính MASCOT_COLLIDER_HALF quanh
 * vị trí hiện tại của mascot. Chỉ áp dụng trong resolveFloorMove.
 */
function pushOutOfMascot(p: { x: number; z: number }, radius: number): boolean {
  const dx = p.x - mascotRuntimePose.x;
  const dz = p.z - mascotRuntimePose.z;
  const d2 = dx * dx + dz * dz;
  const need = MASCOT_COLLIDER_HALF + radius;
  if (d2 >= need * need) return false;
  const d = Math.sqrt(d2);
  if (d < 1e-6) {
    p.z = mascotRuntimePose.z + need;
    return true;
  }
  const push = need - d;
  p.x += (dx / d) * push;
  p.z += (dz / d) * push;
  return true;
}

/** Tốc độ đi bộ / chạy (m/s). Văn phòng dài 53.5m nên đi bộ ~3.2 m/s là vừa. */
export const WALK_SPEED = 3.2;
export const RUN_SPEED = 5.6;

/** Gia tốc / hãm (m/s²) để tăng tốc và dừng mượt, không giật. */
export const ACCELERATION = 22;
export const DECELERATION = 30;

/** Tốc độ xoay mặt theo hướng đi (1/s). */
export const TURN_RATE = 11;

/** Chiều cao tâm nhìn khi camera bám nhân vật. */
export const EYE_HEIGHT = 1.55;

/** Bước nhỏ nhất mỗi lần kiểm va chạm (chống xuyên vật khi chạy nhanh). */
const MAX_SUBSTEP = 0.22;

export interface MoveResult {
  x: number;
  z: number;
  blocked: boolean;
}

/** Bỏ collider 'boundary' (là cả sàn, không phải vật cản) — sàn xử lý bằng clamp. */
const SOLIDS = COLLIDERS.filter((c) => c.group !== 'boundary');

function pushOutOfSolids(p: { x: number; z: number }, radius: number): boolean {
  let blocked = false;

  for (let iter = 0; iter < 3; iter += 1) {
    let corrected = false;

    for (const c of SOLIDS) {
      const nx = Math.min(Math.max(p.x, c.minX), c.maxX);
      const nz = Math.min(Math.max(p.z, c.minZ), c.maxZ);
      const dx = p.x - nx;
      const dz = p.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;

      if (d2 > 1e-8) {
        // Chạm cạnh hoặc góc: đẩy ra theo pháp tuyến -> trượt dọc vật cản.
        const d = Math.sqrt(d2);
        const push = radius - d;
        p.x += (dx / d) * push;
        p.z += (dz / d) * push;
      } else {
        // Tâm nằm trong hộp: đẩy ra theo cạnh gần nhất.
        const toLeft = p.x - c.minX + radius;
        const toRight = c.maxX - p.x + radius;
        const toBack = p.z - c.minZ + radius;
        const toFront = c.maxZ - p.z + radius;
        const min = Math.min(toLeft, toRight, toBack, toFront);
        if (min === toLeft) p.x = c.minX - radius;
        else if (min === toRight) p.x = c.maxX + radius;
        else if (min === toBack) p.z = c.minZ - radius;
        else p.z = c.maxZ + radius;
      }

      corrected = true;
      blocked = true;
    }

    if (!corrected) break;
  }

  return blocked;
}

/**
 * Di chuyển một bước từ (fromX, fromZ) theo (dx, dz) và giải quyết va chạm.
 * Đi chéo vào vật cản vẫn trượt dọc theo vật cản thay vì dính góc.
 */
export function resolveFloorMove(
  fromX: number,
  fromZ: number,
  dx: number,
  dz: number,
  radius = PLAYER_RADIUS,
): MoveResult {
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / MAX_SUBSTEP));
  const stepX = dx / steps;
  const stepZ = dz / steps;

  const p = { x: fromX, z: fromZ };
  let blocked = false;

  for (let i = 0; i < steps; i += 1) {
    p.x += stepX;
    p.z += stepZ;

    if (pushOutOfSolids(p, radius)) blocked = true;
    if (pushOutOfMascot(p, radius)) blocked = true;

    const clampedX = Math.min(Math.max(p.x, FLOOR.minX + radius), FLOOR.maxX - radius);
    const clampedZ = Math.min(Math.max(p.z, FLOOR.minZ + radius), FLOOR.maxZ - radius);
    if (clampedX !== p.x || clampedZ !== p.z) blocked = true;
    p.x = clampedX;
    p.z = clampedZ;
  }

  return { x: p.x, z: p.z, blocked };
}

/** Điểm tới của nút nhanh "Phòng cafe" (trước quầy, không đụng bàn ghế). */
export const CAFE_MOVE_TARGET = { x: 27.0, y: 0, z: 1.6, rotationY: Math.PI };

/** Nội suy góc ngắn nhất (radian). */
export function lerpAngle(current: number, goal: number, k: number): number {
  let d = (goal - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return current + d * k;
}
